import * as React from "react"
import {
  BookmarkIcon,
  ClockIcon,
  LayersIcon,
  SearchIcon,
  StarIcon,
} from "@/components/icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import { OpenStatusBadge } from "@/components/ui/open-status-badge"
import { cleanPageTitle } from "@/lib/clean-title"
import { formatTabTimeFast } from "@/lib/date-format"
import { fuzzyScorePrepared, prepareFuzzyQuery } from "@/lib/fuzzy-match"
import { cn, extractHostFast } from "@/lib/utils"
import { useChromeBookmarksStore } from "@/stores/chrome-bookmarks-store"
import { useHistoryStore } from "@/stores/history-store"
import { useLockStore } from "@/stores/lock-store"
import {
  canonicalizeOpenUrl,
  getOpenSiteEntryKey,
  useOpenTabsStore,
} from "@/stores/open-tabs-store"
import {
  getEffectiveStarFolder,
  useStarredStore,
} from "@/stores/starred-store"

type ResultKind = "open" | "starred" | "bookmark" | "history"

interface QuickSearchItem {
  id: string
  kind: ResultKind
  title: string
  subtitle: string
  url: string
  tabId?: number
  windowId?: number
  isOpen?: boolean
  score: number
  timestamp?: number
}

const KIND_LABEL: Record<ResultKind, string> = {
  open: "标签页",
  starred: "收藏",
  bookmark: "书签",
  history: "历史",
}

function insertTopK<T extends { score: number; timestamp?: number }>(
  arr: T[],
  item: T,
  limit: number
): void {
  if (arr.length < limit) {
    arr.push(item)
    return
  }
  let minIdx = 0
  for (let i = 1; i < arr.length; i++) {
    const cur = arr[i]!
    const min = arr[minIdx]!
    if (
      cur.score < min.score ||
      (cur.score === min.score && (cur.timestamp ?? 0) < (min.timestamp ?? 0))
    ) {
      minIdx = i
    }
  }
  const min = arr[minIdx]!
  if (
    item.score > min.score ||
    (item.score === min.score && (item.timestamp ?? 0) > (min.timestamp ?? 0))
  ) {
    arr[minIdx] = item
  }
}

function sortByScoreDesc(a: QuickSearchItem, b: QuickSearchItem): number {
  if (b.score !== a.score) return b.score - a.score
  return (b.timestamp ?? 0) - (a.timestamp ?? 0)
}

function activateOrOpen(item: QuickSearchItem): void {
  if (typeof chrome === "undefined" || !chrome.tabs) {
    window.open(item.url, "_blank", "noopener,noreferrer")
    return
  }

  if (item.tabId !== undefined) {
    void chrome.tabs.update(item.tabId, { active: true })
    if (item.windowId !== undefined && chrome.windows) {
      void chrome.windows.update(item.windowId, { focused: true })
    }
    return
  }

  const targetKey = canonicalizeOpenUrl(item.url)
  const targetSiteEntryKey =
    item.kind === "bookmark" ? getOpenSiteEntryKey(item.url) : ""
  const openTabs = useOpenTabsStore.getState().tabs
  const existing =
    openTabs.find((t) => canonicalizeOpenUrl(t.url) === targetKey) ??
    (targetSiteEntryKey
      ? openTabs.find((t) => t.siteEntryKey === targetSiteEntryKey)
      : undefined)
  if (existing) {
    void chrome.tabs.update(existing.id, { active: true })
    if (chrome.windows) {
      void chrome.windows.update(existing.windowId, { focused: true })
    }
    return
  }

  void chrome.tabs.create({ url: item.url, active: true })
}

const PAGE_BATCH = 30

function QuickSearchInner({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = React.useState("")
  const deferredQuery = React.useDeferredValue(query)
  const [activeIdx, setActiveIdx] = React.useState(0)
  const [visibleLimit, setVisibleLimit] = React.useState(PAGE_BATCH)
  const listRef = React.useRef<HTMLDivElement | null>(null)

  const openTabs = useOpenTabsStore((s) => s.tabs)
  const openUrlSet = useOpenTabsStore((s) => s.openUrlSet)
  const openSiteEntrySet = useOpenTabsStore((s) => s.openSiteEntrySet)
  const starredItems = useStarredStore((s) => s.items)
  const bookmarkFolders = useChromeBookmarksStore((s) => s.folders)
  const looseBookmarks = useChromeBookmarksStore((s) => s.looseBookmarks)
  const historyEntries = useHistoryStore((s) => s.entries)
  const ensureHistoryLoaded = useHistoryStore((s) => s.ensureLoaded)

  const lockedBookmarkFolders = useLockStore((s) => s.lockedBookmarkFolders)
  const revealedBookmarkFolders = useLockStore((s) => s.revealedBookmarkFolders)
  const lockedStarFolders = useLockStore((s) => s.lockedStarFolders)
  const revealedStarFolders = useLockStore((s) => s.revealedStarFolders)

  React.useEffect(() => {
    ensureHistoryLoaded()
  }, [ensureHistoryLoaded])

  const results = React.useMemo<QuickSearchItem[]>(() => {
    const tokens = prepareFuzzyQuery(deferredQuery)
    if (tokens.length === 0) {
      return openTabs.map((t) => ({
        id: `open-${t.id}`,
        kind: "open",
        title: t.title,
        subtitle: t.domainGroup,
        url: t.url,
        tabId: t.id,
        windowId: t.windowId,
        isOpen: true,
        score: 1,
        timestamp: t.lastAccessed,
      }))
    }

    const seenKeys = new Set<string>()
    const topOpen: QuickSearchItem[] = []
    for (let i = 0; i < openTabs.length; i++) {
      const t = openTabs[i]!
      const score = fuzzyScorePrepared(tokens, [t.title, t.url, t.domainGroup])
      if (score <= 0) continue
      const key = canonicalizeOpenUrl(t.url) || t.url
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      topOpen.push({
        id: `open-${t.id}`,
        kind: "open",
        title: t.title,
        subtitle: t.domainGroup,
        url: t.url,
        tabId: t.id,
        windowId: t.windowId,
        isOpen: true,
        score,
        timestamp: t.lastAccessed,
      })
    }
    topOpen.sort(sortByScoreDesc)

    const hiddenStarSet = new Set(
      lockedStarFolders.filter((f) => !revealedStarFolders.includes(f))
    )
    const topStarred: QuickSearchItem[] = []
    for (let i = 0; i < starredItems.length; i++) {
      const it = starredItems[i]!
      const folder = getEffectiveStarFolder(it)
      if (hiddenStarSet.has(folder)) continue
      const title = cleanPageTitle(it.title)
      const score = fuzzyScorePrepared(tokens, [
        title,
        it.url,
        folder,
        it.note ?? "",
      ])
      if (score <= 0) continue
      const key = canonicalizeOpenUrl(it.url) || it.url
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      insertTopK(
        topStarred,
        {
          id: `star-${it.id}`,
          kind: "starred",
          title,
          subtitle: folder,
          url: it.url,
          isOpen: openUrlSet.has(key),
          score,
          timestamp: it.createdAt,
        },
        30
      )
    }
    topStarred.sort(sortByScoreDesc)

    const hiddenBookmarkSet = new Set(
      lockedBookmarkFolders.filter((id) => !revealedBookmarkFolders.includes(id))
    )
    const topBookmarks: QuickSearchItem[] = []
    for (let f = 0; f < bookmarkFolders.length; f++) {
      const folder = bookmarkFolders[f]!
      if (hiddenBookmarkSet.has(folder.id)) continue
      const list = folder.bookmarks
      for (let i = 0; i < list.length; i++) {
        const b = list[i]!
        const score = fuzzyScorePrepared(tokens, [b.title, b.url, folder.title])
        if (score <= 0) continue
        const key = canonicalizeOpenUrl(b.url) || b.url
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
        const siteEntryKey = getOpenSiteEntryKey(b.url)
        insertTopK(
          topBookmarks,
          {
            id: `bm-${b.id}`,
            kind: "bookmark",
            title: b.title,
            subtitle: folder.title,
            url: b.url,
            isOpen:
              openUrlSet.has(key) ||
              (Boolean(siteEntryKey) && openSiteEntrySet.has(siteEntryKey)),
            score,
          },
          30
        )
      }
    }
    for (let i = 0; i < looseBookmarks.length; i++) {
      const b = looseBookmarks[i]!
      const score = fuzzyScorePrepared(tokens, [b.title, b.url])
      if (score <= 0) continue
      const key = canonicalizeOpenUrl(b.url) || b.url
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      const siteEntryKey = getOpenSiteEntryKey(b.url)
      insertTopK(
        topBookmarks,
        {
          id: `bm-${b.id}`,
          kind: "bookmark",
          title: b.title,
          subtitle: extractHostFast(b.url) || "书签栏",
          url: b.url,
          isOpen:
            openUrlSet.has(key) ||
            (Boolean(siteEntryKey) && openSiteEntrySet.has(siteEntryKey)),
          score,
        },
        30
      )
    }
    topBookmarks.sort(sortByScoreDesc)

    const topHistory: QuickSearchItem[] = []
    for (let i = 0; i < historyEntries.length; i++) {
      const h = historyEntries[i]!
      const score = fuzzyScorePrepared(tokens, [h.title, h.url, h.siteLabel])
      if (score <= 0) continue
      const key = canonicalizeOpenUrl(h.url) || h.url
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      insertTopK(
        topHistory,
        {
          id: `his-${h.id}-${i}`,
          kind: "history",
          title: h.title,
          subtitle: h.host,
          url: h.url,
          isOpen: openUrlSet.has(key),
          score,
          timestamp: h.lastVisitTime,
        },
        40
      )
    }
    topHistory.sort(sortByScoreDesc)

    return [...topOpen, ...topStarred, ...topBookmarks, ...topHistory]
  }, [
    deferredQuery,
    openTabs,
    openUrlSet,
    openSiteEntrySet,
    starredItems,
    bookmarkFolders,
    looseBookmarks,
    historyEntries,
    lockedBookmarkFolders,
    revealedBookmarkFolders,
    lockedStarFolders,
    revealedStarFolders,
  ])

  React.useEffect(() => {
    setActiveIdx(0)
    setVisibleLimit(PAGE_BATCH)
    if (listRef.current) listRef.current.scrollTop = 0
  }, [deferredQuery])

  const safeIdx = results.length > 0 ? Math.min(activeIdx, results.length - 1) : -1

  React.useEffect(() => {
    if (safeIdx >= visibleLimit) {
      setVisibleLimit(Math.min(results.length, safeIdx + PAGE_BATCH))
    }
  }, [safeIdx, visibleLimit, results.length])

  const visibleResults = React.useMemo(
    () => results.slice(0, visibleLimit),
    [results, visibleLimit]
  )

  const handleListScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (visibleLimit >= results.length) return
      const el = e.currentTarget
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
        setVisibleLimit((prev) => Math.min(results.length, prev + PAGE_BATCH))
      }
    },
    [visibleLimit, results.length]
  )

  React.useEffect(() => {
    if (safeIdx < 0 || !listRef.current) return
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-qs-idx="${safeIdx}"]`
    )
    el?.scrollIntoView({ block: "nearest" })
  }, [safeIdx])

  const handleSelect = React.useCallback(
    (item: QuickSearchItem) => {
      activateOrOpen(item)
      onClose()
    },
    [onClose]
  )

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === "Escape") {
      e.preventDefault()
      onClose()
      return
    }
    if (e.key === "ArrowDown") {
      e.preventDefault()
      if (results.length > 0) {
        setActiveIdx((i) => (i + 1) % results.length)
      }
      return
    }
    if (e.key === "ArrowUp") {
      e.preventDefault()
      if (results.length > 0) {
        setActiveIdx((i) => (i - 1 + results.length) % results.length)
      }
      return
    }
    if (e.key === "Enter" && safeIdx >= 0) {
      e.preventDefault()
      const target = results[safeIdx]
      if (target) handleSelect(target)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="跨面板快搜"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[13vh] backdrop-blur-[3px] animate-in-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-12px_rgba(0,0,0,0.3)] animate-in-dialog">
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <SearchIcon size={16} className="shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标签页、收藏、书签、历史"
            autoFocus
            className="min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            Esc
          </kbd>
        </div>

        <div
          ref={listRef}
          onScroll={handleListScroll}
          className="no-scrollbar max-h-[54vh] overflow-y-auto p-2"
        >
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              {query.trim() ? "未找到匹配页面" : "暂无打开的标签页"}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {visibleResults.map((item, idx) => {
                const isSelected = idx === safeIdx
                const timeLabel = item.timestamp
                  ? formatTabTimeFast(item.timestamp)
                  : ""
                const KindIcon =
                  item.kind === "open"
                    ? LayersIcon
                    : item.kind === "starred"
                      ? StarIcon
                      : item.kind === "bookmark"
                        ? BookmarkIcon
                        : ClockIcon

                return (
                  <button
                    key={item.id}
                    type="button"
                    data-qs-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => handleSelect(item)}
                    className={cn(
                      "relative flex w-full items-center gap-2.5 rounded-xl py-2 pr-3 pl-5 text-left transition-colors outline-none",
                      isSelected ? "bg-accent text-foreground" : "text-foreground"
                    )}
                  >
                    {item.isOpen && (
                      <OpenStatusBadge className="absolute top-1/2 left-[7px] -translate-y-1/2" />
                    )}
                    <SimpleFavicon
                      url={item.url}
                      title={item.title}
                      size={16}
                    />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[13.5px] font-medium">
                        {item.title}
                      </span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {item.subtitle}
                      </span>
                    </div>
                    {timeLabel && (
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        {timeLabel}
                      </span>
                    )}
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted/80 px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                      <KindIcon size={11} />
                      {KIND_LABEL[item.kind]}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function QuickSearchPalette({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  if (!open) return null
  return <QuickSearchInner onClose={onClose} />
}
