import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  StarIcon,
  PlusSignIcon,
  Delete02Icon,
  Search01Icon,
  PencilEdit01Icon,
  Folder01Icon,
  SquareLock02Icon,
} from "@hugeicons/core-free-icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import { fuzzyScore } from "@/lib/fuzzy-match"
import { cleanPageTitle } from "@/lib/clean-title"
import { cn } from "@/lib/utils"
import {
  getEffectiveStarFolder,
  inferStarFolder,
  useStarredStore,
  type StarredItem,
} from "@/stores/starred-store"
import { useLockStore } from "@/stores/lock-store"

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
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

export function StarredPanel() {
  const items = useStarredStore((s) => s.items)
  const customFolders = useStarredStore((s) => s.customFolders)
  const addStar = useStarredStore((s) => s.addStar)
  const updateStar = useStarredStore((s) => s.updateStar)
  const removeStar = useStarredStore((s) => s.removeStar)
  const moveStar = useStarredStore((s) => s.moveStar)
  const addFolder = useStarredStore((s) => s.addFolder)
  const renameFolder = useStarredStore((s) => s.renameFolder)
  const deleteFolder = useStarredStore((s) => s.deleteFolder)
  const importData = useStarredStore((s) => s.importData)
  const lockedStarFolders = useLockStore((s) => s.lockedStarFolders)
  const revealedStarFolders = useLockStore((s) => s.revealedStarFolders)
  const toggleStarFolderLock = useLockStore((s) => s.toggleStarFolderLock)
  const toggleRevealStarFolder = useLockStore((s) => s.toggleRevealStarFolder)

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const [backupNotice, setBackupNotice] = React.useState<string | null>(null)

  const handleExport = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      items,
      customFolders,
      lockedStarFolders,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    })
    const urlObj = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = urlObj
    a.download = `tabdeck-stars-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(urlObj)
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as {
        items?: StarredItem[]
        customFolders?: string[]
      }
      const added = await importData({
        items: parsed.items,
        customFolders: parsed.customFolders,
      })
      setBackupNotice(`已导入 ${added} 条新页面`)
      setTimeout(() => setBackupNotice(null), 2500)
    } catch {
      setBackupNotice("导入失败：JSON 格式无效")
      setTimeout(() => setBackupNotice(null), 2500)
    }
  }

  const colCount = useColCount(3)
  const [query, setQuery] = React.useState("")
  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [dropTarget, setDropTarget] = React.useState<{
    folder: string
    itemId?: string
    position?: "before" | "after"
  } | null>(null)
  const [addOpen, setAddOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<StarredItem | null>(null)
  const [folderModal, setFolderModal] = React.useState<
    { mode: "create" } | { mode: "rename"; oldName: string } | null
  >(null)
  const [confirmDelete, setConfirmDelete] = React.useState<
    | { kind: "item"; id: string; title: string; folder: string }
    | { kind: "folder"; name: string }
    | null
  >(null)
  const [folderNameInput, setFolderNameInput] = React.useState("")

  const [title, setTitle] = React.useState("")
  const [url, setUrl] = React.useState("")
  const [folder, setFolder] = React.useState("")
  const [note, setNote] = React.useState("")

  const allFolders = React.useMemo(() => {
    const set = new Set<string>(customFolders)
    for (const item of items) {
      set.add(getEffectiveStarFolder(item))
    }
    return Array.from(set)
  }, [items, customFolders])

  const grouped = React.useMemo(() => {
    const q = query.trim()
    const filtered = q
      ? items.filter(
          (item) =>
            fuzzyScore(q, [
              item.title,
              item.url,
              getEffectiveStarFolder(item),
              item.note,
            ]) > 0
        )
      : items

    const map = new Map<string, StarredItem[]>()
    if (!q) {
      for (const cf of customFolders) {
        map.set(cf, [])
      }
    }
    for (const item of filtered) {
      const key = getEffectiveStarFolder(item)
      const list = map.get(key)
      if (list) list.push(item)
      else map.set(key, [item])
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const aLocked = lockedStarFolders.includes(a) ? 1 : 0
      const bLocked = lockedStarFolders.includes(b) ? 1 : 0
      if (aLocked !== bLocked) return aLocked - bLocked
      if (a === "未分类") return 1
      if (b === "未分类") return -1
      return 0
    })
  }, [items, customFolders, query, lockedStarFolders])

  const columns = React.useMemo(() => {
    const cols: Array<Array<[string, StarredItem[]]>> = Array.from(
      { length: colCount },
      () => []
    )
    const heights = new Array<number>(colCount).fill(0)
    for (const entry of grouped) {
      let minIdx = 0
      for (let i = 1; i < colCount; i++) {
        if (heights[i]! < heights[minIdx]!) minIdx = i
      }
      cols[minIdx]!.push(entry)
      heights[minIdx]! += 2 + Math.min(5, Math.max(1, entry[1].length))
    }
    return cols
  }, [grouped, colCount])

  const openAdd = (presetFolder = "") => {
    setEditing(null)
    setTitle("")
    setUrl("")
    setFolder(presetFolder)
    setNote("")
    setAddOpen(true)
  }

  const openEdit = (item: StarredItem) => {
    setEditing(item)
    setTitle(item.title)
    setUrl(item.url)
    setFolder(item.folder ?? "")
    setNote(item.note ?? "")
    setAddOpen(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editing) {
      await updateStar(editing.id, { title, folder, note })
    } else {
      if (!url.trim()) return
      const fallbackTitle = title.trim() || formatHost(url.trim())
      await addStar({ title: fallbackTitle, url, folder, note })
    }
    setAddOpen(false)
    setEditing(null)
  }

  const handleFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!folderModal || !folderNameInput.trim()) return
    if (folderModal.mode === "create") {
      await addFolder(folderNameInput)
    } else {
      await renameFolder(folderModal.oldName, folderNameInput)
    }
    setFolderModal(null)
    setFolderNameInput("")
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
            placeholder="搜索 Star 页面或文件夹…"
            className="h-9 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none focus:border-ring"
          />
        </div>
        <div className="flex items-center gap-2">
          {backupNotice && (
            <span className="text-xs text-primary">{backupNotice}</span>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleImportFile(e)}
          />
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex h-9 items-center rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-accent hover:text-foreground"
          >
            导出
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-accent hover:text-foreground"
          >
            导入
          </button>
          <button
            type="button"
            onClick={() => {
              setFolderNameInput("")
              setFolderModal({ mode: "create" })
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-accent"
          >
            <HugeiconsIcon icon={Folder01Icon} size={14} aria-hidden="true" />
            新建文件夹
          </button>
          <button
            type="button"
            onClick={() => openAdd()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-accent"
          >
            <HugeiconsIcon icon={PlusSignIcon} size={14} aria-hidden="true" />
            添加页面
          </button>
        </div>
      </div>

      {grouped.length === 0 ? (
        items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center">
            <div className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <HugeiconsIcon icon={StarIcon} size={20} aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-foreground">
              还没有 Star 任何页面
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              可在 标签页 中一键 Star，或先点击上方 新建文件夹 整理自己的分类。
            </p>
          </div>
        ) : (
          <div className="py-12 text-center text-sm text-muted-foreground">
            没有匹配 <strong className="text-foreground">{query}</strong> 的 Star 页面
          </div>
        )
      ) : (
        <div
          className="grid items-start gap-4"
          style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
        >
          {columns.map((colEntries, colIdx) => (
            <div key={colIdx} className="flex min-w-0 flex-col gap-4">
              {colEntries.map(([groupName, groupItems]) => {
                const isCustom = customFolders.includes(groupName)
                const isLocked = lockedStarFolders.includes(groupName)
                const isRevealed = revealedStarFolders.includes(groupName)
                const isHidden = isLocked && !isRevealed
                const isCardDropHover =
                  draggingId !== null && dropTarget?.folder === groupName
                return (
                  <section
                    key={groupName}
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.dataTransfer.dropEffect = "move"
                      setDropTarget((prev) =>
                        prev?.folder === groupName && !prev.itemId
                          ? prev
                          : { folder: groupName }
                      )
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      const draggedId =
                        draggingId || e.dataTransfer.getData("text/plain")
                      setDraggingId(null)
                      setDropTarget(null)
                      if (draggedId) {
                        void moveStar(draggedId, groupName)
                      }
                    }}
                    className={cn(
                      "group/card flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all hover:shadow-[0_6px_18px_rgba(0,0,0,0.06)]",
                      isCardDropHover &&
                        "border-primary/50 ring-2 ring-primary/20"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 px-2 pb-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isHidden && (
                          <HugeiconsIcon
                            icon={SquareLock02Icon}
                            size={14}
                            className="shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <h2 className="truncate text-sm font-semibold text-foreground">
                          {groupName}
                        </h2>
                        <span className="text-xs text-muted-foreground">
                          {groupItems.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {isHidden ? (
                          <button
                            type="button"
                            title="打开"
                            aria-label="打开"
                            onClick={() => toggleRevealStarFolder(groupName)}
                            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          >
                            <HugeiconsIcon icon={SquareLock02Icon} size={14} />
                          </button>
                        ) : (
                          <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover/card:opacity-100">
                            <button
                              type="button"
                              title="添加到此文件夹"
                              aria-label="添加到此文件夹"
                              onClick={() =>
                                openAdd(groupName === "未分类" ? "" : groupName)
                              }
                              className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <HugeiconsIcon icon={PlusSignIcon} size={13} />
                            </button>
                            {groupName !== "未分类" && (
                              <button
                                type="button"
                                title="重命名文件夹"
                                aria-label="重命名文件夹"
                                onClick={() => {
                                  setFolderNameInput(groupName)
                                  setFolderModal({
                                    mode: "rename",
                                    oldName: groupName,
                                  })
                                }}
                                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                              >
                                <HugeiconsIcon
                                  icon={PencilEdit01Icon}
                                  size={13}
                                />
                              </button>
                            )}
                            {isCustom && (
                              <button
                                type="button"
                                title="移除自定义文件夹"
                                aria-label="移除自定义文件夹"
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: "folder",
                                    name: groupName,
                                  })
                                }
                                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive"
                              >
                                <HugeiconsIcon icon={Delete02Icon} size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              title="上锁"
                              aria-label="上锁"
                              onClick={() => {
                                if (isLocked) {
                                  toggleRevealStarFolder(groupName)
                                } else {
                                  void toggleStarFolderLock(groupName)
                                }
                              }}
                              className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <HugeiconsIcon
                                icon={SquareLock02Icon}
                                size={13}
                              />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    {isHidden ? (
                      <div
                        style={{
                          height: `${Math.min(5, Math.max(1, groupItems.length)) * 38}px`,
                        }}
                        className="flex items-center justify-center text-muted-foreground/35 select-none"
                        aria-hidden="true"
                      >
                        <HugeiconsIcon icon={SquareLock02Icon} size={32} />
                      </div>
                    ) : (
                      <div className="no-scrollbar flex max-h-[192px] flex-col gap-0.5 overflow-y-auto">
                      {groupItems.length === 0 ? (
                        <p className="px-2 py-2 text-xs text-muted-foreground">
                          可拖拽页面到此处
                        </p>
                      ) : (
                        groupItems.map((item) => {
                          const dropEdge =
                            dropTarget?.folder === groupName &&
                            dropTarget.itemId === item.id
                              ? dropTarget.position ?? null
                              : null
                          return (
                            <div
                              key={item.id}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = "move"
                                e.dataTransfer.setData("text/plain", item.id)
                                setDraggingId(item.id)
                              }}
                              onDragOver={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                e.dataTransfer.dropEffect = "move"
                                if (draggingId === item.id) {
                                  setDropTarget(null)
                                  return
                                }
                                const rect =
                                  e.currentTarget.getBoundingClientRect()
                                const position: "before" | "after" =
                                  e.clientY - rect.top < rect.height / 2
                                    ? "before"
                                    : "after"
                                setDropTarget((prev) =>
                                  prev?.folder === groupName &&
                                  prev.itemId === item.id &&
                                  prev.position === position
                                    ? prev
                                    : {
                                        folder: groupName,
                                        itemId: item.id,
                                        position,
                                      }
                                )
                              }}
                              onDrop={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                const draggedId =
                                  draggingId ||
                                  e.dataTransfer.getData("text/plain")
                                const pos =
                                  dropTarget?.itemId === item.id
                                    ? dropTarget.position ?? "before"
                                    : "before"
                                setDraggingId(null)
                                setDropTarget(null)
                                if (draggedId && draggedId !== item.id) {
                                  void moveStar(
                                    draggedId,
                                    groupName,
                                    item.id,
                                    pos
                                  )
                                }
                              }}
                              onDragEnd={() => {
                                setDraggingId(null)
                                setDropTarget(null)
                              }}
                              className={cn(
                                "group relative flex cursor-grab items-start gap-1 rounded-lg px-2 py-1.5 transition-colors active:cursor-grabbing hover:bg-accent/80",
                                draggingId === item.id && "opacity-40"
                              )}
                            >
                              {dropEdge === "before" && (
                                <div className="pointer-events-none absolute top-0 right-2 left-2 h-0.5 rounded-full bg-primary" />
                              )}
                              {dropEdge === "after" && (
                                <div className="pointer-events-none absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-primary" />
                              )}
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                draggable={false}
                                className="flex min-w-0 flex-1 items-start gap-2.5 outline-none"
                              >
                                <div className="mt-0.5 shrink-0">
                                  <SimpleFavicon
                                    url={item.url}
                                    title={item.title}
                                    size={16}
                                  />
                                </div>
                                <div className="flex min-w-0 flex-1 flex-col">
                                  <span className="truncate text-sm text-foreground">
                                    {cleanPageTitle(item.title)}
                                  </span>
                                  {item.note && (
                                    <span className="truncate text-xs text-muted-foreground">
                                      {item.note}
                                    </span>
                                  )}
                                </div>
                              </a>
                              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  title="编辑 / 移动分组"
                                  aria-label="编辑 / 移动分组"
                                  onClick={() => openEdit(item)}
                                  className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
                                >
                                  <HugeiconsIcon
                                    icon={PencilEdit01Icon}
                                    size={13}
                                  />
                                </button>
                                <button
                                  type="button"
                                  title="取消 Star"
                                  aria-label="取消 Star"
                                  onClick={() =>
                                    setConfirmDelete({
                                      kind: "item",
                                      id: item.id,
                                      title: cleanPageTitle(item.title),
                                      folder: groupName,
                                    })
                                  }
                                  className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-destructive"
                                >
                                  <HugeiconsIcon
                                    icon={Delete02Icon}
                                    size={13}
                                  />
                                </button>
                              </div>
                            </div>
                          )
                        })
                      )}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          ))}
        </div>
      )}

      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => setAddOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              <h3 className="text-base font-semibold text-foreground">
                {editing ? "编辑页面" : "添加页面"}
              </h3>
              {!editing && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    网址
                  </label>
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                    autoFocus
                    required
                    className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
                  />
                </div>
              )}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground">
                  标题
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="选填"
                  autoFocus={Boolean(editing)}
                  className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  分组
                </label>
                <input
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  placeholder={inferStarFolder(url || editing?.url || "")}
                  className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
                />
                {allFolders.filter((f) => f !== "未分类").length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {allFolders
                      .filter((f) => f !== "未分类")
                      .map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFolder(f)}
                          className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          {f}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded-lg border border-border px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  保存
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {folderModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => setFolderModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <form onSubmit={handleFolderSubmit} className="flex flex-col gap-4">
              <h3 className="text-base font-semibold text-foreground">
                {folderModal.mode === "create"
                  ? "新建文件夹"
                  : "重命名文件夹"}
              </h3>
              <input
                value={folderNameInput}
                onChange={(e) => setFolderNameInput(e.target.value)}
                placeholder="例如：重要文档 / 知识库 / 项目"
                autoFocus
                required
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFolderModal(null)}
                  className="rounded-lg border border-border px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  确定
                </button>
              </div>
            </form>
          </div>
        </div>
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
                {confirmDelete.kind === "folder"
                  ? "确认移除文件夹"
                  : "确认移除"}
              </h3>
              <p className="text-sm break-all text-muted-foreground">
                {confirmDelete.kind === "folder" ? (
                  <>
                    确定要移除文件夹{" "}
                    <strong className="text-foreground">
                      {confirmDelete.name}
                    </strong>{" "}
                    吗？（其中的页面会保留并退回默认分组）
                  </>
                ) : (
                  <>
                    确定要从{" "}
                    <strong className="text-foreground">
                      {confirmDelete.folder}
                    </strong>{" "}
                    移除{" "}
                    <strong className="text-foreground">
                      {confirmDelete.title}
                    </strong>{" "}
                    吗？
                  </>
                )}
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
                    if (confirmDelete.kind === "folder") {
                      await deleteFolder(confirmDelete.name)
                    } else {
                      await removeStar(confirmDelete.id)
                    }
                    setConfirmDelete(null)
                  }}
                  className="rounded-lg bg-destructive px-3.5 py-1.5 text-sm font-medium text-white hover:opacity-90"
                >
                  确认移除
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
