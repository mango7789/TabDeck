import * as React from "react"
import {
  BookmarkPlusIcon,
  CheckIcon,
  ExternalLinkIcon,
  KeyboardIcon,
  StarFilledIcon,
  StarIcon,
  TabDeckLogo,
} from "@/components/icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import {
  DropdownSelect,
  type SelectOption,
} from "@/components/ui/dropdown-select"
import { cleanPageTitle } from "@/lib/clean-title"
import { cn, extractHostFast } from "@/lib/utils"
import {
  getEffectiveStarFolder,
  inferStarFolder,
  normalizeStarUrl,
  useStarredStore,
} from "@/stores/starred-store"

function isSavableWebUrl(rawUrl: string): boolean {
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
    return true
  }
  if (
    rawUrl.startsWith("chrome://") &&
    !rawUrl.startsWith("chrome://newtab")
  ) {
    return true
  }
  return false
}

async function openTabDeckHome(): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.tabs) return
  const ownUrl = chrome.runtime.getURL("index.html")
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const existing = tabs.find(
    (t) =>
      t.url?.startsWith("chrome://newtab") ||
      (t.url && t.url.startsWith(ownUrl))
  )
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true })
  } else {
    await chrome.tabs.create({ url: "chrome://newtab" })
  }
  window.close()
}

export function CapturePopup() {
  const [title, setTitle] = React.useState("")
  const [url, setUrl] = React.useState("")
  const [starFolder, setStarFolder] = React.useState("未分类")
  const [bookmarkFolders, setBookmarkFolders] = React.useState<SelectOption[]>(
    []
  )
  const [bookmarkFolderId, setBookmarkFolderId] = React.useState("1")
  const [bookmarkSaved, setBookmarkSaved] = React.useState(false)
  const [alreadyBookmarked, setAlreadyBookmarked] = React.useState(false)
  const [starFeedback, setStarFeedback] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)

  const hydrateStarred = useStarredStore((s) => s.hydrate)
  const items = useStarredStore((s) => s.items)
  const customFolders = useStarredStore((s) => s.customFolders)
  const addStar = useStarredStore((s) => s.addStar)
  const removeStar = useStarredStore((s) => s.removeStar)

  const normUrl = React.useMemo(() => normalizeStarUrl(url), [url])
  const existingStar = React.useMemo(
    () =>
      normUrl
        ? items.find((i) => normalizeStarUrl(i.url) === normUrl)
        : undefined,
    [items, normUrl]
  )
  const isStarred = Boolean(existingStar)

  const starFolderOptions = React.useMemo<SelectOption[]>(() => {
    const set = new Set<string>(customFolders)
    for (const item of items) {
      const f = getEffectiveStarFolder(item)
      if (f && f !== "未分类") set.add(f)
    }
    const list: SelectOption[] = Array.from(set).map((f) => ({
      value: f,
      label: f,
    }))
    list.push({ value: "未分类", label: "未分类" })
    return list
  }, [items, customFolders])

  React.useEffect(() => {
    void hydrateStarred()
    async function init() {
      try {
        if (typeof chrome !== "undefined" && chrome.tabs) {
          const [tab] = await chrome.tabs.query({
            active: true,
            currentWindow: true,
          })
          const tabUrl = tab?.url ?? ""
          setUrl(tabUrl)
          if (tab?.title) setTitle(cleanPageTitle(tab.title))
          if (isSavableWebUrl(tabUrl)) {
            setStarFolder(inferStarFolder(tabUrl))
          }
        }
        if (typeof chrome !== "undefined" && chrome.bookmarks) {
          const [bar] = await chrome.bookmarks.getSubTree("1")
          const opts: SelectOption[] = []
          for (const child of bar?.children ?? []) {
            if (!child.url) {
              opts.push({
                value: child.id,
                label: child.title || "未命名",
              })
            }
          }
          opts.push({ value: "1", label: "书签栏根目录" })
          setBookmarkFolders(opts)
          if (opts[0]) setBookmarkFolderId(opts[0].value)

          if (chrome.tabs) {
            const [activeTab] = await chrome.tabs.query({
              active: true,
              currentWindow: true,
            })
            if (activeTab?.url && isSavableWebUrl(activeTab.url)) {
              const found = await chrome.bookmarks.search({
                url: activeTab.url,
              })
              if (found.length > 0) setAlreadyBookmarked(true)
            }
          }
        }
      } finally {
        setLoading(false)
      }
    }
    void init()
  }, [hydrateStarred])

  React.useEffect(() => {
    if (!existingStar) return
    setStarFolder(getEffectiveStarFolder(existingStar))
  }, [existingStar])

  const savable = isSavableWebUrl(url)
  const host = React.useMemo(() => extractHostFast(url), [url])

  const handleSaveStar = async () => {
    if (!savable) return
    const targetFolder = starFolder.trim() || "未分类"
    await addStar({
      title: title.trim() || host || url,
      url,
      folder: targetFolder,
      note: existingStar?.note,
    })
    setStarFeedback(isStarred ? "已更新收藏" : "已加入收藏")
    setTimeout(() => setStarFeedback(null), 1600)
  }

  const handleRemoveStar = async () => {
    if (!savable) return
    await removeStar(url)
    setStarFeedback("已取消收藏")
    setTimeout(() => setStarFeedback(null), 1600)
  }

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!savable || typeof chrome === "undefined" || !chrome.bookmarks) return
    await chrome.bookmarks.create({
      parentId: bookmarkFolderId || "1",
      title: title.trim() || host || url,
      url,
    })
    setBookmarkSaved(true)
  }

  return (
    <main className="flex w-[344px] flex-col gap-3 bg-background p-3.5 text-foreground antialiased">
      <header className="flex h-7 items-center justify-between">
        <div className="flex items-center gap-2">
          <TabDeckLogo
            size={24}
            className="shrink-0 drop-shadow-[0_1px_4px_rgba(0,113,227,0.22)]"
          />
          <span className="text-[13.5px] font-semibold tracking-tight">
            TabDeck
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title="设置快捷键"
            aria-label="设置快捷键"
            onClick={() => {
              if (typeof chrome !== "undefined" && chrome.tabs?.create) {
                void chrome.tabs.create({
                  url: "chrome://extensions/shortcuts",
                })
                window.close()
              }
            }}
            className="inline-flex size-7 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <KeyboardIcon size={13} />
          </button>
          <button
            type="button"
            onClick={() => void openTabDeckHome()}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            打开看板
            <ExternalLinkIcon size={12} />
          </button>
        </div>
      </header>

      {loading ? (
        <div className="td-card py-10 text-center text-xs text-muted-foreground">
          正在读取当前页面…
        </div>
      ) : !savable ? (
        <div className="td-card flex flex-col items-center gap-2.5 p-5 text-center">
          <p className="text-[13px] font-medium text-foreground">
            当前页面不支持收藏
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            仅支持常规网页
          </p>
          <button
            type="button"
            onClick={() => void openTabDeckHome()}
            className="td-btn-primary mt-1 h-9 w-full rounded-[10px]"
          >
            打开 TabDeck
          </button>
        </div>
      ) : (
        <>
          {/* 1. 页面标题卡 */}
          <section className="td-card flex flex-col gap-2.5 p-3.5">
            <div className="flex h-5 items-center gap-2 text-xs text-muted-foreground">
              <SimpleFavicon url={url} title={title || host} size={15} />
              <span className="truncate font-medium">{host}</span>
            </div>
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                setBookmarkSaved(false)
              }}
              placeholder="页面标题"
              className="td-input h-9"
            />
          </section>

          {/* 2. 页面收藏卡（与下方书签栏卡完全等高对称） */}
          <section className="td-card flex flex-col gap-2.5 p-3.5">
            <div className="flex h-5 items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                {isStarred ? (
                  <StarFilledIcon size={13.5} className="text-amber-500" />
                ) : (
                  <StarIcon size={13.5} className="text-muted-foreground" />
                )}
                页面收藏
              </span>
              {starFeedback ? (
                <span className="text-[11px] font-medium text-primary">
                  {starFeedback}
                </span>
              ) : isStarred ? (
                <button
                  type="button"
                  onClick={() => void handleRemoveStar()}
                  className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  取消收藏
                </button>
              ) : null}
            </div>

            <DropdownSelect
              value={starFolder}
              options={starFolderOptions}
              onChange={setStarFolder}
              placeholder="选择分组"
              placement="bottom"
              creatable
              createLabel="新建分组"
            />

            <button
              type="button"
              onClick={() => void handleSaveStar()}
              className={cn(
                "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border text-[13px] font-medium transition-colors",
                isStarred
                  ? "border-amber-500/40 bg-amber-500/12 text-amber-600 hover:bg-amber-500/18 dark:text-amber-400"
                  : "border-transparent bg-primary text-primary-foreground hover:opacity-90"
              )}
            >
              {isStarred ? (
                <StarFilledIcon size={13.5} />
              ) : (
                <StarIcon size={13.5} />
              )}
              {isStarred ? "更新收藏分组" : "加入收藏"}
            </button>
          </section>

          {/* 3. Chrome 书签栏卡（与上方页面收藏卡完全等高对称） */}
          <form
            onSubmit={handleSaveBookmark}
            className="td-card flex flex-col gap-2.5 p-3.5"
          >
            <div className="flex h-5 items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <BookmarkPlusIcon
                  size={13.5}
                  className="text-muted-foreground"
                />
                Chrome 书签栏
              </span>
              {alreadyBookmarked && !bookmarkSaved && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  已在书签栏
                </span>
              )}
            </div>

            <DropdownSelect
              value={bookmarkFolderId}
              options={bookmarkFolders}
              onChange={(val) => {
                setBookmarkFolderId(val)
                setBookmarkSaved(false)
              }}
              placeholder="选择书签组"
              placement="top"
            />

            <button
              type="submit"
              disabled={bookmarkSaved}
              className={cn(
                "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border text-[13px] font-medium transition-colors",
                bookmarkSaved
                  ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "border-border bg-background text-foreground hover:bg-accent"
              )}
            >
              {bookmarkSaved ? (
                <>
                  <CheckIcon size={13.5} />
                  已存入书签栏
                </>
              ) : (
                <>
                  <BookmarkPlusIcon size={13.5} />
                  存入书签栏
                </>
              )}
            </button>
          </form>
        </>
      )}
    </main>
  )
}
