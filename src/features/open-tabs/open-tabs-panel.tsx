import * as React from "react"
import {
  CloseIcon,
  CopyCleanIcon,
  LayersIcon,
  SearchIcon,
  StarFilledIcon,
  StarIcon,
} from "@/components/icons"
import { PaginationBar } from "@/components/pagination-bar"
import { SimpleFavicon } from "@/components/simple-favicon"
import { EmptyState } from "@/components/ui/empty-state"
import { Modal } from "@/components/ui/modal"
import { SearchInput } from "@/components/ui/search-input"
import { formatTabTimeFast } from "@/lib/date-format"
import { fuzzyScorePrepared, prepareFuzzyQuery } from "@/lib/fuzzy-match"
import { distributeMasonry, useResponsiveCols } from "@/lib/layout"
import { cn } from "@/lib/utils"
import {
  useOpenTabsStore,
  type OpenTabEntry,
} from "@/stores/open-tabs-store"
import { normalizeStarUrl, useStarredStore } from "@/stores/starred-store"

const CARDS_PER_PAGE = 9

const OpenTabRow = React.memo(function OpenTabRow({
  tab,
  onActivate,
  onRequestClose,
}: {
  tab: OpenTabEntry
  onActivate: (tab: OpenTabEntry) => void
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
      </button>

      <div
        className={cn(
          "shrink-0 items-center gap-0.5",
          starred ? "flex" : "hidden group-hover:flex"
        )}
      >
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
          className={cn(
            "td-icon-btn td-icon-btn-danger",
            starred && "hidden group-hover:inline-flex"
          )}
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

export function OpenTabsPanel() {
  const tabs = useOpenTabsStore((s) => s.tabs)
  const [query, setQuery] = React.useState("")
  const deferredQuery = React.useDeferredValue(query)
  const [page, setPage] = React.useState(1)
  const [confirmClose, setConfirmClose] = React.useState<{
    ids: number[]
    target: string
    count?: number
    isDuplicateClean?: boolean
  } | null>(null)
  const colCount = useResponsiveCols(3)

  // 检测完全相同 URL 的重复打开标签页（保留最新访问的一份）
  const duplicateTabIds = React.useMemo(() => {
    const seen = new Set<string>()
    const dupIds: number[] = []
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i]!
      const key = normalizeStarUrl(t.url)
      if (!key) continue
      if (seen.has(key)) {
        dupIds.push(t.id)
      } else {
        seen.add(key)
      }
    }
    return dupIds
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

  const handleRequestCloseSingle = React.useCallback((tab: OpenTabEntry) => {
    setConfirmClose({
      ids: [tab.id],
      target: tab.title,
    })
  }, [])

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
                  target: "重复打开的相同网址",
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
                  <section
                    key={domainName}
                    className="td-card-interactive group/card flex flex-col gap-2 p-4"
                  >
                    <div className="flex h-7 items-center justify-between gap-2 px-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <SimpleFavicon
                          url={groupTabs[0]!.url}
                          title={domainName}
                          size={15}
                        />
                        <h2 className="truncate text-[13.5px] font-semibold text-foreground">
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
                          className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground opacity-0 transition-[background-color,color,opacity] group-hover/card:opacity-100 hover:bg-destructive/10 hover:text-destructive"
                        >
                          全关
                        </button>
                      )}
                    </div>

                    <div className="no-scrollbar flex max-h-[178px] flex-col gap-0.5 overflow-y-auto">
                      {groupTabs.map((tab) => (
                        <OpenTabRow
                          key={tab.id}
                          tab={tab}
                          onActivate={handleActivate}
                          onRequestClose={handleRequestCloseSingle}
                        />
                      ))}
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

      <Modal
        open={Boolean(confirmClose)}
        onClose={() => setConfirmClose(null)}
        onConfirm={executeClose}
        title="确认关闭标签页"
      >
        {confirmClose && (
          <div className="flex flex-col gap-4">
            <p className="text-[13px] leading-relaxed break-all text-muted-foreground">
              {confirmClose.isDuplicateClean ? (
                <>
                  检测到{" "}
                  <strong className="font-semibold text-foreground">
                    {confirmClose.count}
                  </strong>{" "}
                  个完全相同的重复标签页，将自动保留最新访问的一份并关闭其余副本
                </>
              ) : confirmClose.count ? (
                <>
                  确定要关闭{" "}
                  <strong className="font-semibold text-foreground">
                    {confirmClose.target}
                  </strong>{" "}
                  下的 {confirmClose.count} 个标签页吗？
                </>
              ) : (
                <>
                  确定要关闭{" "}
                  <strong className="font-semibold text-foreground">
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
                className="td-btn"
              >
                取消
              </button>
              <button
                type="button"
                onClick={executeClose}
                className="td-btn-danger"
              >
                确认关闭
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
