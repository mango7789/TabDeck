import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { BookmarkAdd01Icon, StarIcon } from "@hugeicons/core-free-icons"
import { useStarredStore } from "@/stores/starred-store"
import { cleanPageTitle } from "@/lib/clean-title"
import { cn } from "@/lib/utils"

interface FolderOption {
  id: string
  title: string
}

export function CapturePopup() {
  const [title, setTitle] = React.useState("")
  const [url, setUrl] = React.useState("")
  const [folders, setFolders] = React.useState<FolderOption[]>([])
  const [folderId, setFolderId] = React.useState("1")
  const [saved, setSaved] = React.useState(false)
  const [loading, setLoading] = React.useState(true)

  const hydrateStarred = useStarredStore((s) => s.hydrate)
  const toggleStar = useStarredStore((s) => s.toggleStar)
  const isStarred = useStarredStore((s) => (url ? s.isStarred(url) : false))

  React.useEffect(() => {
    void hydrateStarred()
    async function init() {
      try {
        if (typeof chrome !== "undefined" && chrome.tabs) {
          const [tab] = await chrome.tabs.query({
            active: true,
            currentWindow: true,
          })
          if (tab?.url) setUrl(tab.url)
          if (tab?.title) setTitle(cleanPageTitle(tab.title))
        }
        if (typeof chrome !== "undefined" && chrome.bookmarks) {
          const [bar] = await chrome.bookmarks.getSubTree("1")
          const opts: FolderOption[] = []
          for (const child of bar?.children ?? []) {
            if (!child.url) {
              opts.push({ id: child.id, title: child.title || "未命名" })
            }
          }
          setFolders(opts)
          setFolderId("1")
        }
      } finally {
        setLoading(false)
      }
    }
    void init()
  }, [hydrateStarred])

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!url.trim() || typeof chrome === "undefined" || !chrome.bookmarks) return
    await chrome.bookmarks.create({
      parentId: folderId || "1",
      title: title.trim() || url,
      url,
    })
    setSaved(true)
  }

  return (
    <main className="flex w-80 flex-col gap-4 bg-background p-4 text-foreground antialiased">
      <div className="flex items-center justify-between">
        <h1 className="text-sm font-semibold">收藏当前页面</h1>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-muted-foreground">
          正在读取页面…
        </p>
      ) : (
        <>
          {url && (
            <button
              type="button"
              onClick={() =>
                void toggleStar({ title: title || url, url })
              }
              className={cn(
                "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition-colors",
                isStarred
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-border bg-card text-foreground hover:bg-accent"
              )}
            >
              <HugeiconsIcon icon={StarIcon} size={15} aria-hidden="true" />
              {isStarred ? "已加入 Star（点击取消）" : "一键 Star 当前页面"}
            </button>
          )}

          <form onSubmit={handleSaveBookmark} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">标题</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-ring"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">网址</label>
              <input
                value={url}
                readOnly
                className="h-8 rounded-lg border border-border bg-muted/40 px-2.5 text-xs text-muted-foreground outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">文件夹</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="h-8 rounded-lg border border-border bg-background px-2 text-sm outline-none focus:border-ring"
              >
                <option value="1">书签栏根目录</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!url.trim() || saved}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <HugeiconsIcon icon={BookmarkAdd01Icon} size={15} aria-hidden="true" />
              {saved ? "已保存到书签" : "保存到书签"}
            </button>
          </form>
        </>
      )}
    </main>
  )
}
