import * as React from "react"
import {
  ArchiveIcon,
  CloseIcon,
  CopyCleanIcon,
  LayersIcon,
  SearchIcon,
  StarFilledIcon,
  StarIcon,
  VolumeIcon,
  VolumeMutedIcon,
} from "@/components/icons"
import { PaginationBar } from "@/components/pagination-bar"
import { SimpleFavicon } from "@/components/simple-favicon"
import { EmptyState } from "@/components/ui/empty-state"
import { Modal } from "@/components/ui/modal"
import { SearchInput } from "@/components/ui/search-input"
import { formatTabTimeFast } from "@/lib/date-format"
import { useFaviconTint } from "@/lib/favicon-tint"
import { fuzzyScorePrepared, prepareFuzzyQuery } from "@/lib/fuzzy-match"
import { distributeMasonry, useResponsiveCols } from "@/lib/layout"
import { cn } from "@/lib/utils"
import {
  canonicalizeOpenUrl,
  useOpenTabsStore,
  type OpenTabEntry,
} from "@/stores/open-tabs-store"
import { normalizeStarUrl, useStarredStore } from "@/stores/starred-store"

const CARDS_PER_PAGE = 9

function defaultStashFolderName(label?: string): string {
  const now = new Date()
  const mm = String(now.getMonth() + 1).padStart(2, "0")
  const dd = String(now.getDate()).padStart(2, "0")
  const hh = String(now.getHours()).padStart(2, "0")
  const mi = String(now.getMinutes()).padStart(2, "0")
  return label ? `${label} ${mm}-${dd}` : `暂存 ${mm}-${dd} ${hh}:${mi}`
}

const OpenTabRow = React.memo(function OpenTabRow({
  tab,
  isDuplicate,
  onActivate,
  onToggleMute,
  onRequestClose,
}: {
  tab: OpenTabEntry
  isDuplicate: boolean
  onActivate: (tab: OpenTabEntry) => void
  onToggleMute: (tab: OpenTabEntry) => void
  onRequestClose: (tab: OpenTabEntry) => void
}) {
  const normUrl = React.useMemo(() => normalizeStarUrl(tab.url), [tab.url])
  const starred = useStarredStore((s) =>
    normUrl ? s.starredUrlSet.has(normUrl) : false
  )
  const requestStar = useStarredStore((s) => s.requestStar)
  const removeStar = useStarredStore((s) => s.removeStar)
  const timeLabel = formatTabTimeFast(tab.lastAccessed)

  return (
    <div className="group flex h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-2 transition-colors hover:bg-accent/80">
      <button
        type="button"
        onClick={() => onActivate(tab)}
        className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
      >
        {tab.active && (
          <span
            title="其所在窗口当前激活标签页"
            className="size-1.5 shrink-0 rounded-full bg-primary"
          />
        )}
        <span className="min-w-0 flex-1 truncate text-[13.5px] text-foreground">
          {tab.title}
        </span>
        {isDuplicate && (
          <span className="shrink-0 rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
            重复
          </span>
        )}
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        {(tab.audible || tab.muted) && (
          <button
            type="button"
            title={tab.muted ? "取消静音" : "静音"}
            aria-label={tab.muted ? "取消静音" : "静音"}
            onClick={() => onToggleMute(tab)}
            className={cn(
              "td-icon-btn",
              tab.audible &&
                !tab.muted &&
                "text-primary hover:bg-primary/10 hover:text-primary"
            )}
          >
            {tab.muted ? (
              <VolumeMutedIcon size={13} />
            ) : (
              <VolumeIcon size={13} />
            )}
          </button>
        )}
        <button
          type="button"
          title={starred ? "取消收藏" : "加入收藏"}
          aria-label={starred ? "取消收藏" : "加入收藏"}
          onClick={() => {
            if (starred) {
              void removeStar(tab.url)
            } else {
              requestStar({ title: tab.title, url: tab.url })
            }
          }}
          className={cn(
            "td-icon-btn",
            starred &&
              "text-amber-600 hover:bg-amber-500/12 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-400"
          )}
        >
          {starred ? <StarFilledIcon size={13} /> : <StarIcon size={13} />}
        </button>
        <button
          type="button"
          title="关闭此标签页"
          aria-label="关闭此标签页"
          onClick={() => onRequestClose(tab)}
          className="td-icon-btn td-icon-btn-danger"
        >
          <CloseIcon size={13} />
        </button>
      </div>

      {timeLabel && (
        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums select-none">
          {timeLabel}
        </span>
      )}
    </div>
  )
})

const OpenTabGroupCard = React.memo(function OpenTabGroupCard({
  domainName,
  groupTabs,
  duplicateTabIdSet,
  onActivate,
  onToggleMute,
  onRequestCloseSingle,
  onRequestCloseGroup,
  onRequestCloseDuplicates,
  onRequestStashGroup,
}: {
  domainName: string
  groupTabs: OpenTabEntry[]
  duplicateTabIdSet: ReadonlySet<number>
  onActivate: (tab: OpenTabEntry) => void
  onToggleMute: (tab: OpenTabEntry) => void
  onRequestCloseSingle: (tab: OpenTabEntry) => void
  onRequestCloseGroup: (domainName: string, groupTabs: OpenTabEntry[]) => void
  onRequestCloseDuplicates: (domainName: string, dupIds: number[]) => void
  onRequestStashGroup: (domainName: string, groupTabs: OpenTabEntry[]) => void
}) {
  const firstUrl = groupTabs[0]!.url
  const tintRgb = useFaviconTint(domainName, firstUrl)
  const groupDupIds = React.useMemo(
    () =>
      groupTabs
        .filter((t) => duplicateTabIdSet.has(t.id))
        .map((t) => t.id),
    [groupTabs, duplicateTabIdSet]
  )

  return (
    <section
      style={
        tintRgb
          ? ({ "--card-tint-rgb": tintRgb } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "td-card-interactive group/card flex flex-col gap-2 p-4",
        tintRgb && "td-card-favicon-tint"
      )}
    >
      <div className="flex h-7 items-center justify-between gap-2 px-2">
        <div className="flex min-w-0 items-center gap-2">
          <SimpleFavicon url={firstUrl} title={domainName} size={15} />
          <h2 className="truncate text-[13.5px] font-semibold text-foreground">
            {domainName}
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {groupTabs.length}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {groupDupIds.length > 0 && (
            <button
              type="button"
              title="关闭此组重复标签页"
              onClick={() => onRequestCloseDuplicates(domainName, groupDupIds)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10"
            >
              去重 ({groupDupIds.length})
            </button>
          )}
          {groupTabs.length > 1 && (
            <button
              type="button"
              title="暂存到收藏"
              onClick={() => onRequestStashGroup(domainName, groupTabs)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              暂存
            </button>
          )}
          {groupTabs.length > 1 && (
            <button
              type="button"
              title="关闭此组全部标签页"
              onClick={() => onRequestCloseGroup(domainName, groupTabs)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              关闭全部
            </button>
          )}
        </div>
      </div>

      <div className="no-scrollbar flex max-h-[178px] flex-col gap-0.5 overflow-y-auto">
        {groupTabs.map((tab) => (
          <OpenTabRow
            key={tab.id}
            tab={tab}
            isDuplicate={duplicateTabIdSet.has(tab.id)}
            onActivate={onActivate}
            onToggleMute={onToggleMute}
            onRequestClose={onRequestCloseSingle}
          />
        ))}
      </div>
    </section>
  )
})

export function OpenTabsPanel() {
  const tabs = useOpenTabsStore((s) => s.tabs)
  const toggleTabMute = useOpenTabsStore((s) => s.toggleTabMute)
  const addStarsBatch = useStarredStore((s) => s.addStarsBatch)
  const [query, setQuery] = React.useState("")
  const deferredQuery = React.useDeferredValue(query)
  const [page, setPage] = React.useState(1)
  const [confirmClose, setConfirmClose] = React.useState<{
    ids: number[]
    target: string
    count?: number
    isDuplicateClean?: boolean
  } | null>(null)
  const [stashModal, setStashModal] = React.useState<{
    tabs: OpenTabEntry[]
    folderName: string
    closeAfter: boolean
  } | null>(null)
  const colCount = useResponsiveCols(3)

  // 检测相同页面的重复打开标签页（按 canonicalizeOpenUrl 归一化，保留最新访问的一份）
  const { duplicateTabIds, duplicateTabIdSet } = React.useMemo(() => {
    const seen = new Set<string>()
    const dupIds: number[] = []
    const dupSet = new Set<number>()
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i]!
      const key = canonicalizeOpenUrl(t.url)
      if (!key) continue
      if (seen.has(key)) {
        dupIds.push(t.id)
        dupSet.add(t.id)
      } else {
        seen.add(key)
      }
    }
    return { duplicateTabIds: dupIds, duplicateTabIdSet: dupSet }
  }, [tabs])

  const filtered = React.useMemo(() => {
    const tokens = prepareFuzzyQuery(deferredQuery)
    if (tokens.length === 0) return tabs
    return tabs.filter(
      (t) => fuzzyScorePrepared(tokens, [t.title, t.url, t.domainGroup]) > 0
    )
  }, [tabs, deferredQuery])

  const groups = React.useMemo(() => {
    const map = new Map<string, OpenTabEntry[]>()
    for (let i = 0; i < filtered.length; i++) {
      const tab = filtered[i]!
      const list = map.get(tab.domainGroup)
      if (list) list.push(tab)
      else map.set(tab.domainGroup, [tab])
    }
    // tabs 本身已按 lastAccessed 倒序，每组首项即为最新访问项
    return Array.from(map.entries()).sort(
      ([, a], [, b]) => (b[0]?.lastAccessed ?? 0) - (a[0]?.lastAccessed ?? 0)
    )
  }, [filtered])

  const totalPages = Math.max(1, Math.ceil(groups.length / CARDS_PER_PAGE))
  const safePage = Math.min(page, totalPages)

  React.useEffect(() => {
    setPage(1)
  }, [deferredQuery])

  const pageGroups = React.useMemo(() => {
    const start = (safePage - 1) * CARDS_PER_PAGE
    return groups.slice(start, start + CARDS_PER_PAGE)
  }, [groups, safePage])

  const columns = React.useMemo(
    () =>
      distributeMasonry(
        pageGroups,
        colCount,
        (entry) => 2 + Math.min(5, entry[1].length)
      ),
    [pageGroups, colCount]
  )

  const handleActivate = React.useCallback((tab: OpenTabEntry) => {
    if (typeof chrome === "undefined" || !chrome.tabs) return
    void chrome.tabs.update(tab.id, { active: true })
    if (chrome.windows) {
      void chrome.windows.update(tab.windowId, { focused: true })
    }
  }, [])

  const handleToggleMute = React.useCallback(
    (tab: OpenTabEntry) => {
      void toggleTabMute(tab.id, !tab.muted)
    },
    [toggleTabMute]
  )

  const handleRequestCloseSingle = React.useCallback((tab: OpenTabEntry) => {
    setConfirmClose({
      ids: [tab.id],
      target: tab.title,
    })
  }, [])

  const handleRequestCloseGroup = React.useCallback(
    (domainName: string, groupTabs: OpenTabEntry[]) => {
      setConfirmClose({
        ids: groupTabs.map((t) => t.id),
        target: domainName,
        count: groupTabs.length,
      })
    },
    []
  )

  const handleRequestCloseDuplicates = React.useCallback(
    (domainName: string, dupIds: number[]) => {
      setConfirmClose({
        ids: dupIds,
        target: domainName,
        count: dupIds.length,
        isDuplicateClean: true,
      })
    },
    []
  )

  const handleRequestStashGroup = React.useCallback(
    (domainName: string, groupTabs: OpenTabEntry[]) => {
      setStashModal({
        tabs: groupTabs,
        folderName: defaultStashFolderName(domainName),
        closeAfter: true,
      })
    },
    []
  )

  const executeStash = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stashModal) return
    const targetFolder = stashModal.folderName.trim() || defaultStashFolderName()
    await addStarsBatch(
      stashModal.tabs.map((t) => ({ title: t.title, url: t.url })),
      targetFolder
    )
    if (
      stashModal.closeAfter &&
      typeof chrome !== "undefined" &&
      chrome.tabs
    ) {
      void chrome.tabs.remove(stashModal.tabs.map((t) => t.id))
    }
    setStashModal(null)
  }

  const executeClose = () => {
    if (!confirmClose || typeof chrome === "undefined" || !chrome.tabs) return
    void chrome.tabs.remove(confirmClose.ids)
    setConfirmClose(null)
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="搜索标签页"
        />
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {groups.length} 组 · {filtered.length} 个页面
          </span>
          {duplicateTabIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setConfirmClose({
                  ids: duplicateTabIds,
                  target: "重复标签页",
                  count: duplicateTabIds.length,
                  isDuplicateClean: true,
                })
              }
              className="td-btn text-primary"
            >
              <CopyCleanIcon size={14} />
              关闭重复 ({duplicateTabIds.length})
            </button>
          )}
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setStashModal({
                  tabs: filtered,
                  folderName: defaultStashFolderName(
                    query.trim() || undefined
                  ),
                  closeAfter: true,
                })
              }
              className="td-btn"
            >
              <ArchiveIcon size={13.5} />
              暂存
            </button>
          )}
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setConfirmClose({
                  ids: filtered.map((t) => t.id),
                  target: query.trim()
                    ? `匹配「${query.trim()}」`
                    : "全部标签页",
                  count: filtered.length,
                })
              }
              className="td-btn hover:border-destructive/30 hover:bg-destructive/8 hover:text-destructive"
            >
              关闭全部
            </button>
          )}
        </div>
      </div>

      {tabs.length === 0 ? (
        <EmptyState
          icon={<LayersIcon size={18} />}
          title="暂无其他打开的页面"
          description="打开任意网页后，这里会自动按站点域名聚合全部活跃标签页"
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<SearchIcon size={18} />}
          title={
            <>
              没有匹配 <strong className="font-semibold">{query.trim()}</strong>{" "}
              的标签页
            </>
          }
          description="支持标题、网址与站点名称缩写模糊匹配"
        />
      ) : (
        <>
          <div
            className="grid items-start gap-4"
            style={{
              gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
            }}
          >
            {columns.map((colGroups, colIdx) => (
              <div key={colIdx} className="flex min-w-0 flex-col gap-4">
                {colGroups.map(([domainName, groupTabs]) => (
                  <OpenTabGroupCard
                    key={domainName}
                    domainName={domainName}
                    groupTabs={groupTabs}
                    duplicateTabIdSet={duplicateTabIdSet}
                    onActivate={handleActivate}
                    onToggleMute={handleToggleMute}
                    onRequestCloseSingle={handleRequestCloseSingle}
                    onRequestCloseGroup={handleRequestCloseGroup}
                    onRequestCloseDuplicates={handleRequestCloseDuplicates}
                    onRequestStashGroup={handleRequestStashGroup}
                  />
                ))}
              </div>
            ))}
          </div>

          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            onChange={setPage}
          />
        </>
      )}

      <Modal
        open={Boolean(confirmClose)}
        onClose={() => setConfirmClose(null)}
        onConfirm={executeClose}
        title={confirmClose?.isDuplicateClean ? "关闭重复标签页" : "关闭标签页"}
      >
        {confirmClose && (
          <div className="flex flex-col gap-4">
            {confirmClose.isDuplicateClean ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-[13.5px] leading-snug font-medium text-foreground">
                  关闭 {confirmClose.count} 个重复标签页
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  保留最新一份，关闭较旧的
                </p>
              </div>
            ) : confirmClose.count ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-[13.5px] leading-snug font-medium break-all text-foreground">
                  {confirmClose.target}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  共 {confirmClose.count} 个标签页
                </p>
              </div>
            ) : (
              <p className="text-[13.5px] leading-snug font-medium break-all text-foreground">
                {confirmClose.target}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClose(null)}
                className="td-btn"
              >
                取消
              </button>
              <button
                type="button"
                onClick={executeClose}
                className="td-btn-danger"
              >
                关闭
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(stashModal)}
        onClose={() => setStashModal(null)}
        title="暂存到收藏"
      >
        {stashModal && (
          <form onSubmit={executeStash} className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                收藏分组（共 {stashModal.tabs.length} 个页面）
              </label>
              <input
                value={stashModal.folderName}
                onChange={(e) =>
                  setStashModal({ ...stashModal, folderName: e.target.value })
                }
                placeholder="分组名称"
                autoFocus
                required
                className="td-input"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5 select-none">
              <span className="text-[13px] font-medium text-foreground">
                暂存后关闭标签页
              </span>
              <input
                type="checkbox"
                checked={stashModal.closeAfter}
                onChange={(e) =>
                  setStashModal({ ...stashModal, closeAfter: e.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <div className="flex justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setStashModal(null)}
                className="td-btn"
              >
                取消
              </button>
              <button type="submit" className="td-btn-primary">
                暂存
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
