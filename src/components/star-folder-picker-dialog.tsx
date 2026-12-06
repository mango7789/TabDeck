import * as React from "react"
import {
  getEffectiveStarFolder,
  inferStarFolder,
  useStarredStore,
} from "@/stores/starred-store"
import { cleanPageTitle } from "@/lib/clean-title"
import { cn } from "@/lib/utils"

export function StarFolderPickerDialog() {
  const pending = useStarredStore((s) => s.pendingStar)
  const closePending = useStarredStore((s) => s.closePendingStar)
  const items = useStarredStore((s) => s.items)
  const customFolders = useStarredStore((s) => s.customFolders)
  const addStar = useStarredStore((s) => s.addStar)

  const [folder, setFolder] = React.useState("")

  const allFolders = React.useMemo(() => {
    const set = new Set<string>(customFolders)
    for (const item of items) {
      const f = getEffectiveStarFolder(item)
      if (f && f !== "未分类") set.add(f)
    }
    return Array.from(set)
  }, [items, customFolders])

  React.useEffect(() => {
    if (!pending) return
    const inferred = inferStarFolder(pending.url)
    setFolder(inferred === "未分类" ? "" : inferred)
  }, [pending])

  if (!pending) return null

  const cleanTitle = cleanPageTitle(pending.title || pending.url)
  const trimmedFolder = folder.trim()
  const isNewFolder =
    trimmedFolder.length > 0 && !allFolders.includes(trimmedFolder)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!trimmedFolder) return
    await addStar({
      title: cleanTitle,
      url: pending.url,
      folder: trimmedFolder,
    })
    closePending()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      onClick={closePending}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-semibold text-foreground">
              选择文件夹
            </h3>
            <p className="truncate text-xs text-muted-foreground">
              {cleanTitle}
            </p>
          </div>

          {allFolders.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {allFolders.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFolder(f)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                    trimmedFolder === f
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-foreground hover:bg-accent"
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <input
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              placeholder="选择上方文件夹，或输入新文件夹名"
              autoFocus
              required
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
            />
            {isNewFolder && (
              <span className="text-[11px] text-primary">
                将自动新建文件夹 <strong className="font-semibold">{trimmedFolder}</strong>
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closePending}
              className="rounded-lg border border-border px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!trimmedFolder}
              className="rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-45"
            >
              确定
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
