import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Bookmark02Icon,
  StarIcon,
  Layers01Icon,
  Clock01Icon,
  Analytics01Icon,
  Cancel01Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons"
import { SimpleBookmarksGrid } from "@/features/simple-bookmarks/simple-bookmarks-grid"
import {
  OpenTabsPanel,
  useOpenTabs,
} from "@/features/open-tabs/open-tabs-panel"
import { StarredPanel } from "@/features/starred-tab/starred-panel"
import { HistoryPanel } from "@/features/history/history-panel"
import { StatsPanel } from "@/features/stats/stats-panel"
import { StarFolderPickerDialog } from "@/components/star-folder-picker-dialog"
import { useChromeBookmarksStore } from "@/stores/chrome-bookmarks-store"
import { useStarredStore } from "@/stores/starred-store"
import { useLockStore } from "@/stores/lock-store"
import { cn } from "@/lib/utils"

type ActiveTab = "bookmarks" | "open" | "starred" | "history" | "stats"

const DEFAULT_TAB_ORDER: ActiveTab[] = [
  "bookmarks",
  "open",
  "starred",
  "history",
  "stats",
]
const TAB_ORDER_KEY = "bbb_tab_order_v1"
const ACTIVE_TAB_KEY = "bbb_active_tab_v1"

function readInitialActiveTab(): ActiveTab {
  try {
    const saved = localStorage.getItem(ACTIVE_TAB_KEY)
    if (saved && DEFAULT_TAB_ORDER.includes(saved as ActiveTab)) {
      return saved as ActiveTab
    }
  } catch {
    // ignore
  }
  return readInitialTabOrder()[0] ?? "bookmarks"
}

function sanitizeOrder(raw: unknown): ActiveTab[] {
  if (!Array.isArray(raw)) return DEFAULT_TAB_ORDER
  const valid = raw.filter((t): t is ActiveTab =>
    DEFAULT_TAB_ORDER.includes(t as ActiveTab)
  )
  const missing = DEFAULT_TAB_ORDER.filter((t) => !valid.includes(t))
  return [...valid, ...missing]
}

function readInitialTabOrder(): ActiveTab[] {
  try {
    const raw = localStorage.getItem(TAB_ORDER_KEY)
    if (raw) return sanitizeOrder(JSON.parse(raw))
  } catch {
    // ignore
  }
  return DEFAULT_TAB_ORDER
}

function isNewTabUrl(url?: string): boolean {
  if (!url) return false
  if (url.startsWith("chrome://newtab")) return true
  if (
    typeof chrome !== "undefined" &&
    chrome.runtime?.id &&
    url.startsWith(`chrome-extension://${chrome.runtime.id}/index.html`)
  ) {
    return true
  }
  return false
}

function useOtherNewTabs() {
  const [otherIds, setOtherIds] = React.useState<number[]>([])
  const [dismissed, setDismissed] = React.useState(false)

  React.useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.tabs) return

    let alive = true
    const check = async () => {
      try {
        const current = await chrome.tabs.getCurrent()
        const currentId = current?.id
        const list = await chrome.tabs.query({ currentWindow: true })
        if (!alive) return
        const ids = list
          .filter(
            (t) =>
              t.id !== undefined &&
              t.id !== currentId &&
              isNewTabUrl(t.url)
          )
          .map((t) => t.id as number)
        setOtherIds(ids)
        if (ids.length === 0) setDismissed(false)
      } catch {
        // ignore
      }
    }

    void check()
    const onChange = () => {
      void check()
    }
    chrome.tabs.onCreated.addListener(onChange)
    chrome.tabs.onRemoved.addListener(onChange)
    chrome.tabs.onUpdated.addListener(onChange)
    return () => {
      alive = false
      chrome.tabs.onCreated.removeListener(onChange)
      chrome.tabs.onRemoved.removeListener(onChange)
      chrome.tabs.onUpdated.removeListener(onChange)
    }
  }, [])

  const closeOthers = React.useCallback(async () => {
    if (otherIds.length === 0 || typeof chrome === "undefined" || !chrome.tabs)
      return
    await chrome.tabs.remove(otherIds)
    setOtherIds([])
  }, [otherIds])

  return {
    count: dismissed ? 0 : otherIds.length,
    closeOthers,
    dismiss: () => setDismissed(true),
  }
}

export function App() {
  const [tabOrder, setTabOrder] = React.useState<ActiveTab[]>(readInitialTabOrder)
  const [activeTab, setActiveTab] = React.useState<ActiveTab>(
    readInitialActiveTab
  )

  const handleSelectTab = React.useCallback((tab: ActiveTab) => {
    setActiveTab(tab)
    try {
      localStorage.setItem(ACTIVE_TAB_KEY, tab)
    } catch {
      // ignore
    }
  }, [])
  const [draggingTab, setDraggingTab] = React.useState<ActiveTab | null>(null)
  const [createFolderTrigger, setCreateFolderTrigger] = React.useState(0)

  const hydrateBookmarks = useChromeBookmarksStore((s) => s.hydrate)
  const hydrateStarred = useStarredStore((s) => s.hydrate)
  const hydrateLock = useLockStore((s) => s.hydrate)
  const starredCount = useStarredStore((s) => s.items.length)
  const openTabs = useOpenTabs()
  const otherNewTabs = useOtherNewTabs()

  React.useEffect(() => {
    void hydrateBookmarks()
    void hydrateStarred()
    void hydrateLock()
    if (typeof chrome !== "undefined" && chrome.storage?.sync) {
      void chrome.storage.sync.get(TAB_ORDER_KEY).then((res) => {
        if (res[TAB_ORDER_KEY]) {
          const next = sanitizeOrder(res[TAB_ORDER_KEY])
          setTabOrder(next)
          try {
            localStorage.setItem(TAB_ORDER_KEY, JSON.stringify(next))
          } catch {
            // ignore
          }
        }
      })
    }
  }, [hydrateBookmarks, hydrateStarred, hydrateLock])

  const persistTabOrder = React.useCallback((next: ActiveTab[]) => {
    setTabOrder(next)
    try {
      localStorage.setItem(TAB_ORDER_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    if (typeof chrome !== "undefined" && chrome.storage?.sync) {
      void chrome.storage.sync.set({ [TAB_ORDER_KEY]: next })
    }
  }, [])

  const handleTabDragEnter = (target: ActiveTab) => {
    if (!draggingTab || draggingTab === target) return
    setTabOrder((prev) => {
      const fromIdx = prev.indexOf(draggingTab)
      const toIdx = prev.indexOf(target)
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev
      const next = [...prev]
      next.splice(fromIdx, 1)
      next.splice(toIdx, 0, draggingTab)
      return next
    })
  }

  const tabMeta: Record<
    ActiveTab,
    { label: string; icon: typeof Bookmark02Icon; count?: number }
  > = {
    bookmarks: { label: "书签", icon: Bookmark02Icon },
    open: {
      label: "标签页",
      icon: Layers01Icon,
      count: openTabs.length > 0 ? openTabs.length : undefined,
    },
    starred: {
      label: "Star",
      icon: StarIcon,
      count: starredCount > 0 ? starredCount : undefined,
    },
    history: { label: "历史", icon: Clock01Icon },
    stats: { label: "统计", icon: Analytics01Icon },
  }

  return (
    <div className="min-h-svh text-foreground">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-10 pt-12 pb-14 max-sm:px-4 max-sm:pt-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <nav
            role="tablist"
            aria-label="页面视图"
            className="inline-flex items-center gap-1 rounded-2xl bg-black/[0.045] p-1 dark:bg-white/[0.06]"
          >
            {tabOrder.map((tabId) => {
              const meta = tabMeta[tabId]
              const isSelected = activeTab === tabId
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  draggable
                  aria-selected={isSelected}
                  onClick={() => handleSelectTab(tabId)}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move"
                    e.dataTransfer.setData("text/plain", tabId)
                    setDraggingTab(tabId)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = "move"
                    handleTabDragEnter(tabId)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    persistTabOrder(tabOrder)
                    setDraggingTab(null)
                  }}
                  onDragEnd={() => {
                    persistTabOrder(tabOrder)
                    setDraggingTab(null)
                  }}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-medium transition-all select-none",
                    isSelected
                      ? "bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                      : "text-muted-foreground hover:text-foreground",
                    draggingTab === tabId && "scale-95 opacity-55 ring-2 ring-primary/40"
                  )}
                >
                  <HugeiconsIcon
                    icon={meta.icon}
                    size={15}
                    className={isSelected ? "text-primary" : undefined}
                    aria-hidden="true"
                  />
                  {meta.label}
                  {meta.count !== undefined && (
                    <span
                      className={cn(
                        "ml-0.5 rounded-full px-1.5 text-[11px] tabular-nums",
                        isSelected
                          ? "bg-primary/10 text-primary"
                          : "bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]"
                      )}
                    >
                      {meta.count}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="flex items-center gap-2">
            {activeTab === "bookmarks" && (
              <button
                type="button"
                onClick={() => setCreateFolderTrigger((n) => n + 1)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-accent"
              >
                <HugeiconsIcon
                  icon={PlusSignIcon}
                  size={14}
                  aria-hidden="true"
                />
                新建书签组
              </button>
            )}
            {otherNewTabs.count > 0 && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-[0_1px_3px_rgba(0,0,0,0.04)] backdrop-blur-md">
                <span>另外 {otherNewTabs.count} 个新标签页</span>
                <button
                  type="button"
                  onClick={() => void otherNewTabs.closeOthers()}
                  className="rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  关闭其他
                </button>
                <button
                  type="button"
                  aria-label="忽略提示"
                  onClick={otherNewTabs.dismiss}
                  className="inline-flex size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <HugeiconsIcon icon={Cancel01Icon} size={12} />
                </button>
              </div>
            )}
          </div>
        </header>

        <main>
          {activeTab === "open" ? (
            <OpenTabsPanel tabs={openTabs} />
          ) : activeTab === "starred" ? (
            <StarredPanel />
          ) : activeTab === "history" ? (
            <HistoryPanel />
          ) : activeTab === "stats" ? (
            <StatsPanel />
          ) : (
            <SimpleBookmarksGrid createFolderTrigger={createFolderTrigger} />
          )}
        </main>
      </div>
      <StarFolderPickerDialog />
    </div>
  )
}

export default App
