import * as React from "react"
import {
  ClockIcon,
  SearchIcon,
  StarFilledIcon,
  StarIcon,
  TrashIcon,
} from "@/components/icons"
import {
  DateRangePicker,
  type DateRange,
} from "@/components/date-range-picker"
import { PaginationBar } from "@/components/pagination-bar"
import { SimpleFavicon } from "@/components/simple-favicon"
import { EmptyState } from "@/components/ui/empty-state"
import { Modal } from "@/components/ui/modal"
import {
  OpenStatusBadge,
  useIsUrlOpen,
} from "@/components/ui/open-status-badge"
import { SearchInput } from "@/components/ui/search-input"
import { formatHistoryTimeFast } from "@/lib/date-format"
import { fuzzyScorePrepared, prepareFuzzyQuery } from "@/lib/fuzzy-match"
import { openSmartLink } from "@/lib/open-or-focus-tab"
import { cn } from "@/lib/utils"
import {
  useHistoryStore,
  type HistoryRecord,
} from "@/stores/history-store"
import {
  canonicalizeOpenUrl,
  useOpenTabsStore,
} from "@/stores/open-tabs-store"
import { normalizeStarUrl, useStarredStore } from "@/stores/starred-store"

const PAGE_SIZE = 11

function getStartOfDay(d: Date): number {
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    0,
    0,
    0,
    0
  ).getTime()
}

function getEndOfDay(d: Date): number {
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    23,
    59,
    59,
    999
  ).getTime()
}

const HistoryRow = React.memo(function HistoryRow({
  entry,
  onRequestDelete,
}: {
  entry: HistoryRecord
  onRequestDelete: (entry: HistoryRecord) => void
}) {
  const normUrl = React.useMemo(
    () => normalizeStarUrl(entry.url),
    [entry.url]
  )
  const starred = useStarredStore((s) =>
    normUrl ? s.starredUrlSet.has(normUrl) : false
  )
  const isOpen = useIsUrlOpen(entry.url)
  const requestStar = useStarredStore((s) => s.requestStar)
  const removeStar = useStarredStore((s) => s.removeStar)
  const timeLabel = formatHistoryTimeFast(entry.lastVisitTime)

  return (
    <div className="group relative flex h-[46px] items-center gap-3 pr-4 pl-5 transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent/60">
      {isOpen && (
        <OpenStatusBadge className="absolute top-1/2 left-[8px] -translate-y-1/2" />
      )}
      <a
        href={entry.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) =>
          openSmartLink(e, entry.url, { preferExistingTab: true })
        }
        className="flex min-w-0 flex-1 items-center gap-3 outline-none"
      >
        <SimpleFavicon url={entry.url} title={entry.title} size={18} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13.5px] font-medium text-foreground">
            {entry.title}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {entry.host}
          </span>
        </div>
      </a>

      <span className="hidden w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:inline-block">
        {timeLabel}
      </span>

      <button
        type="button"
        onClick={() => {
          if (starred) {
            void removeStar(entry.url)
          } else {
            requestStar({ title: entry.title, url: entry.url })
          }
        }}
        className={cn(
          "inline-flex h-7 w-[74px] shrink-0 items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors",
          starred
            ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
            : "border-border bg-background/75 text-muted-foreground hover:bg-accent hover:text-foreground"
        )}
      >
        {starred ? <StarFilledIcon size={12.5} /> : <StarIcon size={12.5} />}
        {starred ? "已收藏" : "收藏"}
      </button>

      <button
        type="button"
        title="删除此条历史记录"
        aria-label="删除此条历史记录"
        onClick={() => onRequestDelete(entry)}
        className="td-icon-btn td-icon-btn-danger size-7 opacity-0 group-hover:opacity-100"
      >
        <TrashIcon size={14} />
      </button>
    </div>
  )
})

export function HistoryPanel() {
  const allEntries = useHistoryStore((s) => s.entries)
  const loading = useHistoryStore((s) => s.loading)
  const ensureLoaded = useHistoryStore((s) => s.ensureLoaded)
  const deleteEntryUrl = useHistoryStore((s) => s.deleteEntryUrl)
  const deleteEntryUrls = useHistoryStore((s) => s.deleteEntryUrls)
  const openUrlSet = useOpenTabsStore((s) => s.openUrlSet)

  const [query, setQuery] = React.useState("")
  const deferredQuery = React.useDeferredValue(query)
  const [dateRange, setDateRange] = React.useState<DateRange | undefined>(
    undefined
  )
  const [page, setPage] = React.useState(1)
  const [confirmDelete, setConfirmDelete] = React.useState<{
    url: string
    title: string
  } | null>(null)
  const [confirmBatchDelete, setConfirmBatchDelete] = React.useState(false)

  React.useEffect(() => {
    ensureLoaded()
  }, [ensureLoaded])

  const indexedEntries = React.useMemo(
    () =>
      allEntries.map((entry) => ({
        entry,
        key: canonicalizeOpenUrl(entry.url) || entry.url,
      })),
    [allEntries]
  )

  const hasActiveFilter = Boolean(deferredQuery.trim() || dateRange?.from)

  const { entries, matchedRawUrls } = React.useMemo(() => {
    const hasDate = Boolean(dateRange?.from)
    const startTs = dateRange?.from ? getStartOfDay(dateRange.from) : 0
    const endTs = dateRange?.to
      ? getEndOfDay(dateRange.to)
      : dateRange?.from
        ? getEndOfDay(dateRange.from)
        : Infinity

    const hasOpen = openUrlSet.size > 0
    const seenKeys = new Set<string>()
    const tokens = prepareFuzzyQuery(deferredQuery)
    const rawUrls: string[] = []

    if (tokens.length === 0) {
      const online: HistoryRecord[] = []
      const offline: HistoryRecord[] = []
      for (let i = 0; i < indexedEntries.length; i++) {
        const { entry, key } = indexedEntries[i]!
        if (hasDate) {
          if (entry.lastVisitTime < startTs || entry.lastVisitTime > endTs) {
            continue
          }
          rawUrls.push(entry.url)
        }
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
        if (hasOpen && openUrlSet.has(key)) {
          online.push(entry)
        } else {
          offline.push(entry)
        }
      }
      const list =
        online.length === 0
          ? offline
          : offline.length === 0
            ? online
            : [...online, ...offline]
      return { entries: list, matchedRawUrls: rawUrls }
    }

    const matchedKeySet = new Set<string>()
    const scored: Array<{
      entry: HistoryRecord
      score: number
      isOpen: boolean
    }> = []
    for (let i = 0; i < indexedEntries.length; i++) {
      const { entry, key } = indexedEntries[i]!
      if (hasDate) {
        if (entry.lastVisitTime < startTs || entry.lastVisitTime > endTs) {
          continue
        }
      }
      if (seenKeys.has(key)) {
        if (matchedKeySet.has(key)) rawUrls.push(entry.url)
        continue
      }
      seenKeys.add(key)
      const score = fuzzyScorePrepared(tokens, [
        entry.title,
        entry.url,
        entry.siteLabel,
      ])
      if (score > 0) {
        matchedKeySet.add(key)
        rawUrls.push(entry.url)
        scored.push({
          entry,
          score,
          isOpen: hasOpen && openUrlSet.has(key),
        })
      }
    }

    scored.sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1
      if (b.score !== a.score) return b.score - a.score
      return b.entry.lastVisitTime - a.entry.lastVisitTime
    })
    return {
      entries: scored.map((x) => x.entry),
      matchedRawUrls: rawUrls,
    }
  }, [indexedEntries, openUrlSet, deferredQuery, dateRange])

  React.useEffect(() => {
    setPage(1)
  }, [deferredQuery, dateRange])

  const totalPages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)

  const pageItems = React.useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return entries.slice(start, start + PAGE_SIZE)
  }, [entries, safePage])

  const handleRequestDelete = React.useCallback((entry: HistoryRecord) => {
    setConfirmDelete({ url: entry.url, title: entry.title })
  }, [])

  return (
    <div className="flex w-full min-w-0 flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="搜索历史"
          />
          <DateRangePicker value={dateRange} onChange={setDateRange} />
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {entries.length > 0
              ? `第 ${(safePage - 1) * PAGE_SIZE + 1}-${Math.min(
                  safePage * PAGE_SIZE,
                  entries.length
                )} 条 · 共 ${entries.length.toLocaleString()} 条`
              : "0 条记录"}
          </span>
          {hasActiveFilter && entries.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmBatchDelete(true)}
              className="td-btn hover:border-destructive/30 hover:bg-destructive/8 hover:text-destructive"
            >
              <TrashIcon size={13.5} />
              删除筛选结果
            </button>
          )}
        </div>
      </div>

      {loading ? null : entries.length === 0 ? (
        <EmptyState
          icon={
            query.trim() || dateRange?.from ? (
              <SearchIcon size={18} />
            ) : (
              <ClockIcon size={18} />
            )
          }
          title={
            query.trim() ? (
              <>
                没有匹配{" "}
                <strong className="font-semibold">{query.trim()}</strong>{" "}
                的历史记录
              </>
            ) : dateRange?.from ? (
              "所选日期范围内暂无浏览记录"
            ) : (
              "暂无浏览历史"
            )
          }
          description={
            query.trim() || dateRange?.from
              ? "可尝试放宽关键词或清除日期范围筛选"
              : undefined
          }
        />
      ) : (
        <>
          <div className="td-card flex flex-col divide-y divide-border">
            {pageItems.map((entry) => (
              <HistoryRow
                key={`${entry.id}-${entry.url}`}
                entry={entry}
                onRequestDelete={handleRequestDelete}
              />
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
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={
          confirmDelete
            ? () => {
                void (async () => {
                  await deleteEntryUrl(confirmDelete.url)
                  setConfirmDelete(null)
                })()
              }
            : undefined
        }
        title="删除历史记录"
      >
        {confirmDelete && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <p className="text-[13.5px] leading-snug font-medium break-all text-foreground">
                {confirmDelete.title}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                删除后无法撤销
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="td-btn"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteEntryUrl(confirmDelete.url)
                  setConfirmDelete(null)
                }}
                className="td-btn-danger"
              >
                删除
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmBatchDelete}
        onClose={() => setConfirmBatchDelete(false)}
        onConfirm={() => {
          void (async () => {
            await deleteEntryUrls(matchedRawUrls)
            setConfirmBatchDelete(false)
          })()
        }}
        title="删除筛选结果"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <p className="text-[13.5px] leading-snug font-medium text-foreground">
              删除当前 {entries.length.toLocaleString()} 条历史记录
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              删除后无法撤销
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmBatchDelete(false)}
              className="td-btn"
            >
              取消
            </button>
            <button
              type="button"
              onClick={async () => {
                await deleteEntryUrls(matchedRawUrls)
                setConfirmBatchDelete(false)
              }}
              className="td-btn-danger"
            >
              删除
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
