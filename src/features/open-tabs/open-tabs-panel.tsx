import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  StarIcon,
  Cancel01Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import { PaginationBar } from "@/components/pagination-bar"
import { useStarredStore } from "@/stores/starred-store"
import { fuzzyScore } from "@/lib/fuzzy-match"
import { cleanPageTitle } from "@/lib/clean-title"
import { cn } from "@/lib/utils"

export interface OpenTabEntry {
  id: number
  windowId: number
  title: string
  url: string
  active: boolean
  lastAccessed?: number
}

const CARDS_PER_PAGE = 9

function isTrackableTab(tab: chrome.tabs.Tab): tab is chrome.tabs.Tab & {
  id: number
  url: string
} {
  if (tab.id === undefined || !tab.url) return false
  if (tab.url.startsWith("chrome://newtab")) return false
  if (tab.url.startsWith("chrome-extension://")) return false
  if (tab.url === "about:blank") return false
  return true
}

function getDomainGroup(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    if (u.protocol === "chrome:") return "Chrome"
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    if (host.endsWith("feishu.cn") || host.endsWith("larksuite.com")) return "飞书"
    if (host === "github.com" || host.endsWith(".github.com")) return "GitHub"
    if (host === "mail.google.com") return "Gmail"
    if (host === "gemini.google.com") return "Gemini"
    if (host === "google.com" || host.endsWith(".google.com")) return "Google"
    if (host.endsWith("youtube.com") || host === "youtu.be") return "YouTube"
    if (host.endsWith("bilibili.com")) return "哔哩哔哩"
    if (host.endsWith("xiaohongshu.com")) return "小红书"
    if (host.endsWith("overleaf.com")) return "Overleaf"
    if (host.endsWith("kaggle.com")) return "Kaggle"
    if (host === "chatgpt.com" || host.endsWith("openai.com")) return "ChatGPT"
    if (host.endsWith("claude.ai")) return "Claude"
    return host || "其他"
  } catch {
    return "其他"
  }
}

function formatAccessedTime(ts?: number): string {
  if (!ts) return ""
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return "刚刚"
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`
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
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function useColCount(maxCols: number): number {
  const calc = () => {
    if (typeof window === "undefined") return maxCols
    const w = window.innerWidth
    if (w >= 1024) return maxCols
    if (w >= 640) return Math.min(2, maxCols)
    return 1
  }
  const [cols, setCols] = React.useState(calc)
  React.useEffect(() => {
    const onResize = () => setCols(calc())
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [maxCols])
  return cols
}

export function useOpenTabs(): OpenTabEntry[] {
  const [tabs, setTabs] = React.useState<OpenTabEntry[]>([])

  React.useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.tabs) return

    let alive = true
    const load = async () => {
      try {
        const list = await chrome.tabs.query({})
        if (!alive) return
        const filtered: OpenTabEntry[] = list
          .filter(isTrackableTab)
          .map((t) => ({
            id: t.id,
            windowId: t.windowId,
            title: cleanPageTitle(t.title || t.url),
            url: t.url,
            active: Boolean(t.active),
            lastAccessed: (t as chrome.tabs.Tab & { lastAccessed?: number })
              .lastAccessed,
          }))
          .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
        setTabs(filtered)
      } catch {
        // ignore
      }
    }

    void load()
    const onChange = () => {
      void load()
    }
    chrome.tabs.onCreated.addListener(onChange)
    chrome.tabs.onRemoved.addListener(onChange)
    chrome.tabs.onUpdated.addListener(onChange)
    chrome.tabs.onMoved.addListener(onChange)
    return () => {
      alive = false
      chrome.tabs.onCreated.removeListener(onChange)
      chrome.tabs.onRemoved.removeListener(onChange)
      chrome.tabs.onUpdated.removeListener(onChange)
      chrome.tabs.onMoved.removeListener(onChange)
    }
  }, [])

  return tabs
}

export function OpenTabsPanel({ tabs }: { tabs: OpenTabEntry[] }) {
  const [query, setQuery] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [confirmClose, setConfirmClose] = React.useState<{
    ids: number[]
    target: string
    count?: number
  } | null>(null)
  const colCount = useColCount(3)

  const items = useStarredStore((s) => s.items)
  const isStarred = useStarredStore((s) => s.isStarred)
  const requestStar = useStarredStore((s) => s.requestStar)
  const removeStar = useStarredStore((s) => s.removeStar)
  void items

  const filtered = React.useMemo(() => {
    const q = query.trim()
    if (!q) return tabs
    return tabs.filter(
      (t) => fuzzyScore(q, [t.title, t.url, getDomainGroup(t.url)]) > 0
    )
  }, [tabs, query])

  const groups = React.useMemo(() => {
    const map = new Map<string, OpenTabEntry[]>()
    for (const tab of filtered) {
      const key = getDomainGroup(tab.url)
      const list = map.get(key)
      if (list) list.push(tab)
      else map.set(key, [tab])
    }
    // 按每组最新访问时间倒序排列
    return Array.from(map.entries()).sort(([, a], [, b]) => {
      const maxA = Math.max(...a.map((t) => t.lastAccessed ?? 0))
      const maxB = Math.max(...b.map((t) => t.lastAccessed ?? 0))
      return maxB - maxA
    })
  }, [filtered])

  const totalPages = Math.max(1, Math.ceil(groups.length / CARDS_PER_PAGE))
  const safePage = Math.min(page, totalPages)

  React.useEffect(() => {
    setPage(1)
  }, [query])

  const pageGroups = React.useMemo(() => {
    const start = (safePage - 1) * CARDS_PER_PAGE
    return groups.slice(start, start + CARDS_PER_PAGE)
  }, [groups, safePage])

  const columns = React.useMemo(() => {
    const cols: Array<Array<[string, OpenTabEntry[]]>> = Array.from(
      { length: colCount },
      () => []
    )
    const heights = new Array<number>(colCount).fill(0)
    for (const entry of pageGroups) {
      let minIdx = 0
      for (let i = 1; i < colCount; i++) {
        if (heights[i]! < heights[minIdx]!) minIdx = i
      }
      cols[minIdx]!.push(entry)
      heights[minIdx]! += 2 + Math.min(5, entry[1].length)
    }
    return cols
  }, [pageGroups, colCount])

  const handleActivate = (tab: OpenTabEntry) => {
    if (typeof chrome === "undefined" || !chrome.tabs) return
    void chrome.tabs.update(tab.id, { active: true })
    if (chrome.windows) {
      void chrome.windows.update(tab.windowId, { focused: true })
    }
  }

  const executeClose = () => {
    if (!confirmClose || typeof chrome === "undefined" || !chrome.tabs) return
    void chrome.tabs.remove(confirmClose.ids)
    setConfirmClose(null)
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 pb-16">
      <div className="flex items-center justify-between gap-3">
        <div className="relative max-w-xs flex-1">
          <HugeiconsIcon
            icon={Search01Icon}
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索当前标签页…"
            className="h-9 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none focus:border-ring"
          />
        </div>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {filtered.length} 个页面
        </span>
      </div>

      {tabs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center text-sm text-muted-foreground">
          暂无其他打开的页面
        </div>
      ) : groups.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          没有匹配 <strong className="text-foreground">{query}</strong> 的页面
        </div>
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
                  <section
                    key={domainName}
                    className="group/card flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-shadow hover:shadow-[0_6px_18px_rgba(0,0,0,0.06)]"
                  >
                    <div className="flex items-center justify-between gap-2 px-2 pb-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <SimpleFavicon
                          url={groupTabs[0]!.url}
                          title={domainName}
                          size={15}
                        />
                        <h2 className="truncate text-sm font-semibold text-foreground">
                          {domainName}
                        </h2>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {groupTabs.length}
                        </span>
                      </div>
                      {groupTabs.length > 1 && (
                        <button
                          type="button"
                          title="关闭此组全部标签页"
                          onClick={() =>
                            setConfirmClose({
                              ids: groupTabs.map((t) => t.id),
                              target: domainName,
                              count: groupTabs.length,
                            })
                          }
                          className="rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground opacity-0 transition-opacity group-hover/card:opacity-100 hover:bg-accent hover:text-destructive"
                        >
                          全关
                        </button>
                      )}
                    </div>

                    <div className="no-scrollbar flex max-h-[192px] flex-col gap-0.5 overflow-y-auto">
                      {groupTabs.map((tab) => {
                        const starred = isStarred(tab.url)
                        const timeLabel = formatAccessedTime(tab.lastAccessed)
                        return (
                          <div
                            key={tab.id}
                            className="group flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/80"
                          >
                            <button
                              type="button"
                              onClick={() => handleActivate(tab)}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
                            >
                              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                                {tab.title}
                              </span>
                            </button>

                            {timeLabel && (
                              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums group-hover:hidden">
                                {timeLabel}
                              </span>
                            )}

                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                title={starred ? "取消 Star" : "加入 Star"}
                                aria-label={starred ? "取消 Star" : "加入 Star"}
                                onClick={() => {
                                  if (starred) {
                                    void removeStar(tab.url)
                                  } else {
                                    requestStar({
                                      title: tab.title,
                                      url: tab.url,
                                    })
                                  }
                                }}
                                className={cn(
                                  "inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-card hover:text-foreground",
                                  starred
                                    ? "text-amber-500 opacity-100 hover:text-amber-600"
                                    : "opacity-0 group-hover:opacity-100"
                                )}
                              >
                                <HugeiconsIcon icon={StarIcon} size={13} />
                              </button>
                              <button
                                type="button"
                                title="关闭标签页"
                                aria-label="关闭标签页"
                                onClick={() =>
                                  setConfirmClose({
                                    ids: [tab.id],
                                    target: tab.title,
                                  })
                                }
                                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-card hover:text-destructive"
                              >
                                <HugeiconsIcon icon={Cancel01Icon} size={13} />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </section>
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
      {confirmClose && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => setConfirmClose(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-4">
              <h3 className="text-base font-semibold text-foreground">
                确认关闭标签页
              </h3>
              <p className="text-sm break-all text-muted-foreground">
                {confirmClose.count ? (
                  <>
                    确定要关闭{" "}
                    <strong className="text-foreground">
                      {confirmClose.target}
                    </strong>{" "}
                    下的 {confirmClose.count} 个标签页吗？
                  </>
                ) : (
                  <>
                    确定要关闭{" "}
                    <strong className="text-foreground">
                      {confirmClose.target}
                    </strong>{" "}
                    吗？
                  </>
                )}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClose(null)}
                  className="rounded-lg border border-border px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={executeClose}
                  className="rounded-lg bg-destructive px-3.5 py-1.5 text-sm font-medium text-white hover:opacity-90"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
