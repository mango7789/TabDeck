import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  StarIcon,
  Search01Icon,
  Delete02Icon,
} from "@hugeicons/core-free-icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import { PaginationBar } from "@/components/pagination-bar"
import { useStarredStore } from "@/stores/starred-store"
import { fuzzyScore } from "@/lib/fuzzy-match"
import { cleanPageTitle } from "@/lib/clean-title"
import { cn } from "@/lib/utils"

interface HistoryEntry {
  id: string
  title: string
  url: string
  lastVisitTime?: number
}

const PAGE_SIZE = 10

function parseDateStart(dateStr: string): number {
  if (!dateStr) return 0
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) return 0
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime()
}

function parseDateEnd(dateStr: string): number {
  if (!dateStr) return Infinity
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) return Infinity
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime()
}

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

function formatVisitTime(ts?: number): string {
  if (!ts) return ""
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return "刚刚"
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  const d = new Date(ts)
  const now = new Date()
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return `${hh}:${mm}`
  }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return `昨天 ${hh}:${mm}`
  }
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`
}

export function HistoryPanel() {
  const [query, setQuery] = React.useState("")
  const [startDate, setStartDate] = React.useState("")
  const [endDate, setEndDate] = React.useState("")
  const [allEntries, setAllEntries] = React.useState<HistoryEntry[]>([])
  const [loading, setLoading] = React.useState(true)
  const [page, setPage] = React.useState(1)
  const [confirmDelete, setConfirmDelete] = React.useState<{
    url: string
    title: string
  } | null>(null)

  const items = useStarredStore((s) => s.items)
  const isStarred = useStarredStore((s) => s.isStarred)
  const requestStar = useStarredStore((s) => s.requestStar)
  const removeStar = useStarredStore((s) => s.removeStar)
  void items

  React.useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.history) {
      setLoading(false)
      return
    }
    let alive = true
    const normalize = (res: chrome.history.HistoryItem[]): HistoryEntry[] =>
      res
        .filter(
          (h): h is chrome.history.HistoryItem & { url: string } =>
            Boolean(h.url) &&
            !h.url!.startsWith("chrome-extension://") &&
            !h.url!.startsWith("chrome://newtab")
        )
        .map((h) => ({
          id: h.id,
          title: cleanPageTitle(h.title || h.url),
          url: h.url,
          lastVisitTime: h.lastVisitTime,
        }))

    let bgTimer: ReturnType<typeof setTimeout> | undefined

    void (async () => {
      try {
        // 第一阶段：先秒拉最近 100 条立即渲染，避免切进 Tab 时卡顿
        const firstBatch = await chrome.history.search({
          text: "",
          startTime: 0,
          maxResults: 100,
        })
        if (!alive) return
        setAllEntries(normalize(firstBatch))
        setLoading(false)

        // 第二阶段：后台空闲时再补齐其余历史供搜索和翻页
        if (firstBatch.length >= 100) {
          bgTimer = setTimeout(async () => {
            try {
              const full = await chrome.history.search({
                text: "",
                startTime: 0,
                maxResults: 100000,
              })
              if (!alive) return
              setAllEntries(normalize(full))
            } catch {
              // ignore
            }
          }, 120)
        }
      } catch {
        if (alive) setLoading(false)
      }
    })()

    return () => {
      alive = false
      if (bgTimer) clearTimeout(bgTimer)
    }
  }, [])

  const entries = React.useMemo(() => {
    const startTs = parseDateStart(startDate)
    const endTs = parseDateEnd(endDate)
    const hasTimeFilter = Boolean(startDate || endDate)
    const timeFiltered = hasTimeFilter
      ? allEntries.filter((e) => {
          const ts = e.lastVisitTime ?? 0
          return ts >= startTs && ts <= endTs
        })
      : allEntries
    const q = query.trim()
    if (!q) return timeFiltered
    return timeFiltered
      .map((entry) => ({
        entry,
        score: fuzzyScore(q, [entry.title, entry.url]),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score
        return (b.entry.lastVisitTime ?? 0) - (a.entry.lastVisitTime ?? 0)
      })
      .map((x) => x.entry)
  }, [allEntries, query, startDate, endDate])

  React.useEffect(() => {
    setPage(1)
  }, [query, startDate, endDate])

  const totalPages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)

  const pageItems = React.useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return entries.slice(start, start + PAGE_SIZE)
  }, [entries, safePage])

  const handleDelete = async (url: string) => {
    if (typeof chrome === "undefined" || !chrome.history) return
    await chrome.history.deleteUrl({ url })
    setAllEntries((prev) => prev.filter((item) => item.url !== url))
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-64 max-w-full">
            <HugeiconsIcon
              icon={Search01Icon}
              size={15}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索历史记录…"
              className="h-9 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none focus:border-ring"
            />
          </div>
          <div className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-xs text-muted-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <input
              type="date"
              aria-label="开始日期"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-xs text-foreground outline-none"
            />
            <span className="text-muted-foreground/60">至</span>
            <input
              type="date"
              aria-label="结束日期"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-xs text-foreground outline-none"
            />
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate("")
                  setEndDate("")
                }}
                className="ml-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                重置
              </button>
            )}
          </div>
        </div>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {entries.length > 0
            ? `第 ${(safePage - 1) * PAGE_SIZE + 1}-${Math.min(
                safePage * PAGE_SIZE,
                entries.length
              )} 条 / 共 ${entries.length} 条`
            : "0 条记录"}
        </span>
      </div>

      {loading ? null : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center text-sm text-muted-foreground">
          {query.trim() ? (
            <>
              没有匹配 <strong className="text-foreground">{query}</strong> 的历史记录
            </>
          ) : (
            "暂无浏览历史"
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
            {pageItems.map((entry) => {
              const starred = isStarred(entry.url)
              const timeLabel = formatVisitTime(entry.lastVisitTime)
              return (
                <div
                  key={`${entry.id}-${entry.url}`}
                  className="group flex items-center gap-3 px-4 py-2.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent/60"
                >
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 flex-1 items-center gap-3 outline-none"
                  >
                    <SimpleFavicon
                      url={entry.url}
                      title={entry.title}
                      size={18}
                    />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-foreground">
                        {entry.title}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {formatHost(entry.url)}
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
                      "inline-flex h-7 w-[76px] shrink-0 items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors",
                      starred
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : "border-border bg-background/70 text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <HugeiconsIcon
                      icon={StarIcon}
                      size={13}
                      aria-hidden="true"
                    />
                    {starred ? "已 Star" : "Star"}
                  </button>

                  <button
                    type="button"
                    title="删除此条历史"
                    aria-label="删除此条历史"
                    onClick={() =>
                      setConfirmDelete({ url: entry.url, title: entry.title })
                    }
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-background hover:text-destructive"
                  >
                    <HugeiconsIcon icon={Delete02Icon} size={14} />
                  </button>
                </div>
              )
            })}
          </div>

          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            onChange={setPage}
          />
        </>
      )}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-4">
              <h3 className="text-base font-semibold text-foreground">
                确认删除历史记录
              </h3>
              <p className="text-sm break-all text-muted-foreground">
                确定要从浏览历史中删除 <strong>{confirmDelete.title}</strong>{" "}
                吗？此操作无法撤销。
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="rounded-lg border border-border px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleDelete(confirmDelete.url)
                    setConfirmDelete(null)
                  }}
                  className="rounded-lg bg-destructive px-3.5 py-1.5 text-sm font-medium text-white hover:opacity-90"
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
