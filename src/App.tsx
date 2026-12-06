import * as React from "react"
import {
  BookmarkIcon,
  ChartIcon,
  ClockIcon,
  CloseIcon,
  LayersIcon,
  StarIcon,
  TabDeckLogo,
  type IconProps,
} from "@/components/icons"
import {
  SortableTabBar,
  type SortableTabItem,
} from "@/components/sortable-tab-bar"
import { StarFolderPickerDialog } from "@/components/star-folder-picker-dialog"
import { HistoryPanel } from "@/features/history/history-panel"
import { OpenTabsPanel } from "@/features/open-tabs/open-tabs-panel"
import { SimpleBookmarksGrid } from "@/features/simple-bookmarks/simple-bookmarks-grid"
import { StarredPanel } from "@/features/starred-tab/starred-panel"
import { StatsPanel } from "@/features/stats/stats-panel"
import { useChromeBookmarksStore } from "@/stores/chrome-bookmarks-store"
import { useHistoryStore } from "@/stores/history-store"
import { useLockStore } from "@/stores/lock-store"
import { useOpenTabsStore } from "@/stores/open-tabs-store"
import { useStarredStore } from "@/stores/starred-store"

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

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  )
}

export function App() {
  const [tabOrder, setTabOrder] =
    React.useState<ActiveTab[]>(readInitialTabOrder)
  const tabOrderRef = React.useRef(tabOrder)
  tabOrderRef.current = tabOrder

  const [activeTab, setActiveTab] =
    React.useState<ActiveTab>(readInitialActiveTab)

  const hydrateBookmarks = useChromeBookmarksStore((s) => s.hydrate)
  const hydrateStarred = useStarredStore((s) => s.hydrate)
  const hydrateLock = useLockStore((s) => s.hydrate)
  const startTabsSync = useOpenTabsStore((s) => s.startSync)
  const ensureHistoryLoaded = useHistoryStore((s) => s.ensureLoaded)

  const starredCount = useStarredStore((s) => s.items.length)
  const openTabsCount = useOpenTabsStore((s) => s.tabs.length)
  const otherNewTabCount = useOpenTabsStore((s) =>
    s.dismissedOtherNewTabs ? 0 : s.otherNewTabIds.length
  )
  const closeOtherNewTabs = useOpenTabsStore((s) => s.closeOtherNewTabs)
  const dismissOtherNewTabs = useOpenTabsStore((s) => s.dismissOtherNewTabs)

  const handleSelectTab = React.useCallback((tab: ActiveTab) => {
    setActiveTab(tab)
    try {
      localStorage.setItem(ACTIVE_TAB_KEY, tab)
    } catch {
      // ignore
    }
  }, [])

  React.useEffect(() => {
    void hydrateBookmarks()
    void hydrateStarred()
    void hydrateLock()
    startTabsSync()

    if (typeof chrome !== "undefined" && chrome.tabs?.getCurrent) {
      void chrome.tabs
        .getCurrent()
        .then((self) => {
          if (
            self?.id !== undefined &&
            self.groupId !== undefined &&
            self.groupId !== -1 &&
            chrome.tabs.ungroup
          ) {
            return chrome.tabs.ungroup(self.id)
          }
          return undefined
        })
        .catch(() => {})
    }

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

    // 若当前非历史/统计视图，延迟至浏览器真正空闲且前台可见时再预热基础历史列表，确保新开标签页首屏与书签点击 0 额外 IPC 开销
    const timer = setTimeout(() => {
      if (typeof document !== "undefined" && document.hidden) return
      if ("requestIdleCallback" in window) {
        window.requestIdleCallback(() => ensureHistoryLoaded(), {
          timeout: 2000,
        })
      } else {
        ensureHistoryLoaded()
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [
    hydrateBookmarks,
    hydrateStarred,
    hydrateLock,
    startTabsSync,
    ensureHistoryLoaded,
  ])

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) {
        return
      }
      if (isEditableElement(e.target)) return
      if (document.querySelector('[role="dialog"]')) return

      if (e.key === "/") {
        const searchEl = document.querySelector<HTMLInputElement>(
          'input[data-tabdeck-search="true"]'
        )
        if (searchEl) {
          e.preventDefault()
          searchEl.focus()
          searchEl.select()
        }
        return
      }

      const idx = Number(e.key) - 1
      if (idx >= 0 && idx < tabOrderRef.current.length) {
        const target = tabOrderRef.current[idx]
        if (target) {
          e.preventDefault()
          handleSelectTab(target)
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handleSelectTab])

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

  const sortableTabs = React.useMemo<Array<SortableTabItem<ActiveTab>>>(() => {
    const tabMeta: Record<
      ActiveTab,
      { label: string; icon: React.FC<IconProps>; count?: number }
    > = {
      bookmarks: { label: "书签", icon: BookmarkIcon },
      open: {
        label: "标签页",
        icon: LayersIcon,
        count: openTabsCount > 0 ? openTabsCount : undefined,
      },
      starred: {
        label: "收藏",
        icon: StarIcon,
        count: starredCount > 0 ? starredCount : undefined,
      },
      history: { label: "历史", icon: ClockIcon },
      stats: { label: "统计", icon: ChartIcon },
    }
    return tabOrder.map((id) => ({
      id,
      ...tabMeta[id],
    }))
  }, [tabOrder, openTabsCount, starredCount])

  return (
    <div className="relative min-h-svh text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_70%_90%_at_50%_-20%,rgba(0,113,227,0.065),transparent_70%)] dark:bg-[radial-gradient(ellipse_70%_90%_at_50%_-20%,rgba(10,132,255,0.09),transparent_70%)]"
      />

      <div className="relative mx-auto flex w-full max-w-[1080px] flex-col gap-5 px-8 pt-12 pb-10 max-sm:px-4 max-sm:pt-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <TabDeckLogo
              size={34}
              className="shrink-0 drop-shadow-[0_2px_6px_rgba(0,113,227,0.22)] select-none"
            />
            <SortableTabBar
              items={sortableTabs}
              activeId={activeTab}
              onSelect={handleSelectTab}
              onReorder={persistTabOrder}
            />
          </div>

          <div className="flex items-center gap-2">
            {otherNewTabCount > 0 ? (
              <div className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs text-muted-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <span>另外 {otherNewTabCount} 个新标签页</span>
                <button
                  type="button"
                  onClick={() => void closeOtherNewTabs()}
                  className="rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  合并关闭
                </button>
                <button
                  type="button"
                  aria-label="忽略提示"
                  onClick={dismissOtherNewTabs}
                  className="td-icon-btn -mr-1"
                >
                  <CloseIcon size={12} />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-1.5 text-[11px] text-muted-foreground/80 select-none md:inline-flex">
                <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  1-5
                </kbd>
                <span>切换视图</span>
                <span className="mx-1 opacity-40">·</span>
                <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  /
                </kbd>
                <span>搜索</span>
              </div>
            )}
          </div>
        </header>

        <main className="min-w-0">
          {activeTab === "open" ? (
            <OpenTabsPanel />
          ) : activeTab === "starred" ? (
            <StarredPanel />
          ) : activeTab === "history" ? (
            <HistoryPanel />
          ) : activeTab === "stats" ? (
            <StatsPanel />
          ) : (
            <SimpleBookmarksGrid />
          )}
        </main>
      </div>

      <StarFolderPickerDialog />
    </div>
  )
}

export default App
