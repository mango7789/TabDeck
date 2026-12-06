import * as React from "react"
import {
  BookmarkIcon,
  ChartIcon,
  ClockIcon,
  CloseIcon,
  KeyboardIcon,
  LayersIcon,
  StarIcon,
  TabDeckLogo,
  type IconProps,
} from "@/components/icons"
import { QuickSearchPalette } from "@/components/quick-search-palette"
import { ShortcutSettingsModal } from "@/components/shortcut-settings-modal"
import {
  SortableTabBar,
  type SortableTabItem,
} from "@/components/sortable-tab-bar"
import { StarFolderPickerDialog } from "@/components/star-folder-picker-dialog"
import {
  IS_MAC,
  formatShortcutDisplay,
  hydrateInPageShortcutsFromSync,
  matchesShortcutEvent,
  normalizeChromeShortcut,
  readInPageShortcuts,
  writeInPageShortcuts,
  type GlobalCommandInfo,
  type InPageShortcutConfig,
} from "@/lib/shortcuts"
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
  const [shortcutConfig, setShortcutConfig] =
    React.useState<InPageShortcutConfig>(readInPageShortcuts)
  const shortcutConfigRef = React.useRef(shortcutConfig)
  shortcutConfigRef.current = shortcutConfig
  const [shortcutModalOpen, setShortcutModalOpen] = React.useState(false)
  const [quickSearchOpen, setQuickSearchOpen] = React.useState(false)
  const [globalCommands, setGlobalCommands] = React.useState<
    GlobalCommandInfo[]
  >([
    {
      name: "open-home",
      label: "直达 TabDeck",
      shortcut: "",
      canonical: "",
    },
    {
      name: "_execute_action",
      label: "快捷保存",
      shortcut: "",
      canonical: "",
    },
  ])

  const refreshGlobalCommands = React.useCallback(() => {
    if (typeof chrome === "undefined" || !chrome.commands?.getAll) return
    void chrome.commands
      .getAll()
      .then((cmds) => {
        const findShortcut = (name: string) =>
          cmds.find((c) => c.name === name)?.shortcut ?? ""
        const homeRaw = findShortcut("open-home")
        const saveRaw = findShortcut("_execute_action")
        setGlobalCommands([
          {
            name: "open-home",
            label: "直达 TabDeck",
            shortcut: homeRaw,
            canonical: normalizeChromeShortcut(homeRaw),
          },
          {
            name: "_execute_action",
            label: "快捷保存",
            shortcut: saveRaw,
            canonical: normalizeChromeShortcut(saveRaw),
          },
        ])
      })
      .catch(() => {})
  }, [])

  const handleChangeShortcutConfig = React.useCallback(
    (next: InPageShortcutConfig) => {
      setShortcutConfig(next)
      writeInPageShortcuts(next)
    },
    []
  )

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

    refreshGlobalCommands()
    void hydrateInPageShortcutsFromSync().then((synced) => {
      if (synced) setShortcutConfig(synced)
    })

    const onVisibilityOrFocus = () => {
      if (typeof document === "undefined" || !document.hidden) {
        refreshGlobalCommands()
      }
    }
    window.addEventListener("focus", onVisibilityOrFocus)
    document.addEventListener("visibilitychange", onVisibilityOrFocus)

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
    return () => {
      clearTimeout(timer)
      window.removeEventListener("focus", onVisibilityOrFocus)
      document.removeEventListener("visibilitychange", onVisibilityOrFocus)
    }
  }, [
    hydrateBookmarks,
    hydrateStarred,
    hydrateLock,
    startTabsSync,
    ensureHistoryLoaded,
    refreshGlobalCommands,
  ])

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return

      const isQuickSearchHotkey =
        (IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.code === "KeyK"
      if (isQuickSearchHotkey) {
        e.preventDefault()
        setQuickSearchOpen((prev) => !prev)
        return
      }

      if (isEditableElement(e.target)) return
      if (document.querySelector('[role="dialog"]')) return

      const cfg = shortcutConfigRef.current
      if (matchesShortcutEvent(e, cfg.searchKey)) {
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

      if (
        !cfg.enableTabNumbers ||
        e.shiftKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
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
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_75%_95%_at_50%_-25%,rgba(59,91,219,0.12),transparent_72%)] dark:bg-[radial-gradient(ellipse_75%_95%_at_50%_-25%,rgba(99,132,255,0.16),transparent_72%)]"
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
              <button
                type="button"
                title="快捷键设置"
                onClick={() => setShortcutModalOpen(true)}
                className="hidden items-center gap-1.5 rounded-xl border border-transparent px-2.5 py-1.5 text-[11px] text-muted-foreground/85 transition-colors select-none hover:border-border hover:bg-card hover:text-foreground md:inline-flex"
              >
                <KeyboardIcon size={13} className="shrink-0 opacity-75" />
                {globalCommands[0]?.canonical && (
                  <>
                    <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {formatShortcutDisplay(globalCommands[0].canonical)}
                    </kbd>
                    <span>直达</span>
                    <span className="mx-0.5 opacity-40">·</span>
                  </>
                )}
                {shortcutConfig.enableTabNumbers && (
                  <>
                    <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      1-5
                    </kbd>
                    <span>视图</span>
                    <span className="mx-0.5 opacity-40">·</span>
                  </>
                )}
                <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {IS_MAC ? "⌘K" : "Ctrl+K"}
                </kbd>
                <span>快搜</span>
                <span className="mx-0.5 opacity-40">·</span>
                <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {formatShortcutDisplay(shortcutConfig.searchKey)}
                </kbd>
                <span>搜索</span>
              </button>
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
      <QuickSearchPalette
        open={quickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
      />
      <ShortcutSettingsModal
        open={shortcutModalOpen}
        onClose={() => setShortcutModalOpen(false)}
        config={shortcutConfig}
        onChangeConfig={handleChangeShortcutConfig}
        globalCommands={globalCommands}
        onRefreshGlobalCommands={refreshGlobalCommands}
      />
    </div>
  )
}

export default App
