import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  StarIcon,
  PencilEdit01Icon,
  Delete02Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import {
  useChromeBookmarksStore,
  type SimpleBookmark,
  type SimpleFolder,
} from "@/stores/chrome-bookmarks-store"
import { useStarredStore } from "@/stores/starred-store"
import { cn } from "@/lib/utils"

type ModalState =
  | { type: "create-folder" }
  | { type: "create-bookmark"; folderId: string; folderTitle: string }
  | { type: "edit-bookmark"; bookmark: SimpleBookmark }
  | { type: "rename-folder"; folder: SimpleFolder }
  | { type: "delete"; id: string; title: string; isFolder: boolean }
  | null

interface DropTarget {
  folderId: string
  bookmarkId?: string
  position?: "before" | "after"
}

function useResponsiveColumnCount(maxCols: number): number {
  const getCols = () => {
    if (typeof window === "undefined") return maxCols
    const w = window.innerWidth
    if (w >= 1024) return maxCols
    if (w >= 640) return Math.min(2, maxCols)
    return 1
  }
  const [cols, setCols] = React.useState(getCols)
  React.useEffect(() => {
    const onResize = () => setCols(getCols())
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [maxCols])
  return cols
}

const BookmarkRow = React.memo(function BookmarkRow({
  bookmark,
  folderId,
  isDragging,
  dropEdge,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onEdit,
  onDelete,
}: {
  bookmark: SimpleBookmark
  folderId: string
  isDragging: boolean
  dropEdge: "before" | "after" | null
  onDragStart: (e: React.DragEvent, bookmarkId: string, folderId: string) => void
  onDragOver: (
    e: React.DragEvent,
    folderId: string,
    bookmarkId: string
  ) => void
  onDrop: (e: React.DragEvent, folderId: string, bookmarkId: string) => void
  onDragEnd: () => void
  onEdit: (b: SimpleBookmark) => void
  onDelete: (b: SimpleBookmark) => void
}) {
  const starred = useStarredStore((s) => s.isStarred(bookmark.url))
  const requestStar = useStarredStore((s) => s.requestStar)
  const removeStar = useStarredStore((s) => s.removeStar)

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, bookmark.id, folderId)}
      onDragOver={(e) => onDragOver(e, folderId, bookmark.id)}
      onDrop={(e) => onDrop(e, folderId, bookmark.id)}
      onDragEnd={onDragEnd}
      className={cn(
        "group relative flex cursor-grab items-center gap-1 rounded-lg px-2 py-1.5 transition-colors active:cursor-grabbing hover:bg-accent/80",
        isDragging && "opacity-40"
      )}
    >
      {dropEdge === "before" && (
        <div className="pointer-events-none absolute top-0 right-2 left-2 h-0.5 rounded-full bg-primary" />
      )}
      {dropEdge === "after" && (
        <div className="pointer-events-none absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-primary" />
      )}
      <a
        href={bookmark.url}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        className="flex min-w-0 flex-1 items-center gap-2.5 outline-none"
      >
        <SimpleFavicon url={bookmark.url} title={bookmark.title} size={16} />
        <span className="min-w-0 truncate text-sm text-foreground">
          {bookmark.title}
        </span>
      </a>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          title={starred ? "取消 Star" : "加入 Star"}
          aria-label={starred ? "取消 Star" : "加入 Star"}
          onClick={() => {
            if (starred) {
              void removeStar(bookmark.url)
            } else {
              requestStar({ title: bookmark.title, url: bookmark.url })
            }
          }}
          className={cn(
            "inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground",
            starred && "text-amber-500 opacity-100 hover:text-amber-600"
          )}
        >
          <HugeiconsIcon icon={StarIcon} size={13} />
        </button>
        <button
          type="button"
          title="编辑"
          aria-label="编辑"
          onClick={() => onEdit(bookmark)}
          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
        >
          <HugeiconsIcon icon={PencilEdit01Icon} size={13} />
        </button>
        <button
          type="button"
          title="删除"
          aria-label="删除"
          onClick={() => onDelete(bookmark)}
          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-destructive"
        >
          <HugeiconsIcon icon={Delete02Icon} size={13} />
        </button>
      </div>
    </div>
  )
})

export function SimpleBookmarksGrid({
  createFolderTrigger = 0,
}: {
  createFolderTrigger?: number
}) {
  const folders = useChromeBookmarksStore((s) => s.folders)
  const looseBookmarks = useChromeBookmarksStore((s) => s.looseBookmarks)
  const loading = useChromeBookmarksStore((s) => s.loading)
  const createBookmark = useChromeBookmarksStore((s) => s.createBookmark)
  const createFolder = useChromeBookmarksStore((s) => s.createFolder)
  const updateNode = useChromeBookmarksStore((s) => s.updateNode)
  const removeNode = useChromeBookmarksStore((s) => s.removeNode)
  const moveBookmark = useChromeBookmarksStore((s) => s.moveBookmark)

  const colCount = useResponsiveColumnCount(4)
  const [modal, setModal] = React.useState<ModalState>(null)
  const [titleInput, setTitleInput] = React.useState("")
  const [urlInput, setUrlInput] = React.useState("")

  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [dropTarget, setDropTarget] = React.useState<DropTarget | null>(null)

  React.useEffect(() => {
    if (createFolderTrigger > 0) {
      setTitleInput("")
      setUrlInput("")
      setModal({ type: "create-folder" })
    }
  }, [createFolderTrigger])

  const openCreateBookmark = React.useCallback((folder: SimpleFolder) => {
    setTitleInput("")
    setUrlInput("")
    setModal({
      type: "create-bookmark",
      folderId: folder.id,
      folderTitle: folder.title,
    })
  }, [])

  const openEditBookmark = React.useCallback((bookmark: SimpleBookmark) => {
    setTitleInput(bookmark.title)
    setUrlInput(bookmark.url)
    setModal({ type: "edit-bookmark", bookmark })
  }, [])

  const openRenameFolder = React.useCallback((folder: SimpleFolder) => {
    setTitleInput(folder.title)
    setUrlInput("")
    setModal({ type: "rename-folder", folder })
  }, [])

  const openDeleteBookmark = React.useCallback((bookmark: SimpleBookmark) => {
    setModal({
      type: "delete",
      id: bookmark.id,
      title: bookmark.title,
      isFolder: false,
    })
  }, [])

  const openDeleteFolder = React.useCallback((folder: SimpleFolder) => {
    setModal({
      type: "delete",
      id: folder.id,
      title: folder.title,
      isFolder: true,
    })
  }, [])

  const handleDragStart = React.useCallback(
    (e: React.DragEvent, bookmarkId: string) => {
      e.dataTransfer.effectAllowed = "move"
      e.dataTransfer.setData("text/plain", bookmarkId)
      setDraggingId(bookmarkId)
    },
    []
  )

  const handleRowDragOver = React.useCallback(
    (e: React.DragEvent, folderId: string, bookmarkId: string) => {
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = "move"
      if (draggingId === bookmarkId) {
        setDropTarget(null)
        return
      }
      const rect = e.currentTarget.getBoundingClientRect()
      const position: "before" | "after" =
        e.clientY - rect.top < rect.height / 2 ? "before" : "after"
      setDropTarget((prev) =>
        prev?.folderId === folderId &&
        prev.bookmarkId === bookmarkId &&
        prev.position === position
          ? prev
          : { folderId, bookmarkId, position }
      )
    },
    [draggingId]
  )

  const handleCardDragOver = React.useCallback(
    (e: React.DragEvent, folderId: string) => {
      e.preventDefault()
      e.dataTransfer.dropEffect = "move"
      setDropTarget((prev) =>
        prev?.folderId === folderId && !prev.bookmarkId ? prev : { folderId }
      )
    },
    []
  )

  const handleRowDrop = React.useCallback(
    (e: React.DragEvent, folderId: string, bookmarkId: string) => {
      e.preventDefault()
      e.stopPropagation()
      const draggedId = draggingId || e.dataTransfer.getData("text/plain")
      const pos =
        dropTarget?.bookmarkId === bookmarkId
          ? dropTarget.position ?? "before"
          : "before"
      setDraggingId(null)
      setDropTarget(null)
      if (draggedId && draggedId !== bookmarkId) {
        void moveBookmark(draggedId, folderId, bookmarkId, pos)
      }
    },
    [draggingId, dropTarget, moveBookmark]
  )

  const handleCardDrop = React.useCallback(
    (e: React.DragEvent, folderId: string) => {
      e.preventDefault()
      const draggedId = draggingId || e.dataTransfer.getData("text/plain")
      setDraggingId(null)
      setDropTarget(null)
      if (draggedId) {
        void moveBookmark(draggedId, folderId)
      }
    },
    [draggingId, moveBookmark]
  )

  const handleDragEnd = React.useCallback(() => {
    setDraggingId(null)
    setDropTarget(null)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modal) return
    if (modal.type === "create-folder") {
      if (!titleInput.trim()) return
      await createFolder(titleInput)
    } else if (modal.type === "create-bookmark") {
      if (!urlInput.trim()) return
      await createBookmark(modal.folderId, titleInput, urlInput)
    } else if (modal.type === "edit-bookmark") {
      await updateNode(modal.bookmark.id, { title: titleInput, url: urlInput })
    } else if (modal.type === "rename-folder") {
      if (!titleInput.trim()) return
      await updateNode(modal.folder.id, { title: titleInput })
    }
    setModal(null)
  }

  const handleDeleteConfirm = async () => {
    if (!modal || modal.type !== "delete") return
    await removeNode(modal.id, modal.isFolder)
    setModal(null)
  }

  const cards = React.useMemo(() => {
    const list: Array<{ folder: SimpleFolder; editable: boolean }> = [
      ...folders.map((folder) => ({ folder, editable: true })),
      ...(looseBookmarks.length > 0
        ? [
            {
              folder: { id: "1", title: "其他书签", bookmarks: looseBookmarks },
              editable: false,
            },
          ]
        : []),
    ]
    return list
  }, [folders, looseBookmarks])

  const columns = React.useMemo(() => {
    const cols: Array<Array<{ folder: SimpleFolder; editable: boolean }>> =
      Array.from({ length: colCount }, () => [])
    const heights = new Array<number>(colCount).fill(0)

    for (const card of cards) {
      let minIdx = 0
      for (let i = 1; i < colCount; i++) {
        if (heights[i]! < heights[minIdx]!) minIdx = i
      }
      cols[minIdx]!.push(card)
      heights[minIdx]! += 2 + Math.min(5, Math.max(1, card.folder.bookmarks.length))
    }
    return cols
  }, [cards, colCount])

  if (loading) {
    return null
  }

  if (cards.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center text-sm text-muted-foreground">
        书签栏暂时为空
      </div>
    )
  }

  return (
    <>
      <div
        className="grid items-start gap-4"
        style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
      >
        {columns.map((colCards, colIdx) => (
          <div key={colIdx} className="flex min-w-0 flex-col gap-4">
            {colCards.map(({ folder, editable }) => {
              const isCardDropHover =
                draggingId !== null && dropTarget?.folderId === folder.id
              return (
                <section
                  key={folder.id}
                  onDragOver={(e) => handleCardDragOver(e, folder.id)}
                  onDrop={(e) => handleCardDrop(e, folder.id)}
                  className={cn(
                    "group/card flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all hover:shadow-[0_6px_18px_rgba(0,0,0,0.06)]",
                    isCardDropHover && "border-primary/50 ring-2 ring-primary/20"
                  )}
                >
                  <div className="flex items-center justify-between gap-2 px-2 pb-1">
                    <h2 className="truncate text-sm font-semibold text-foreground">
                      {folder.title}
                    </h2>
                    {editable && (
                      <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover/card:opacity-100">
                        <button
                          type="button"
                          title="新建书签"
                          aria-label="新建书签"
                          onClick={() => openCreateBookmark(folder)}
                          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <HugeiconsIcon icon={PlusSignIcon} size={13} />
                        </button>
                        <button
                          type="button"
                          title="重命名"
                          aria-label="重命名"
                          onClick={() => openRenameFolder(folder)}
                          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <HugeiconsIcon icon={PencilEdit01Icon} size={13} />
                        </button>
                        <button
                          type="button"
                          title="删除文件夹"
                          aria-label="删除文件夹"
                          onClick={() => openDeleteFolder(folder)}
                          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive"
                        >
                          <HugeiconsIcon icon={Delete02Icon} size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="no-scrollbar flex max-h-[192px] flex-col gap-0.5 overflow-y-auto">
                    {folder.bookmarks.length === 0 ? (
                      <p className="px-2 py-2 text-xs text-muted-foreground">
                        可拖拽书签到此处
                      </p>
                    ) : (
                      folder.bookmarks.map((bookmark) => (
                        <BookmarkRow
                          key={bookmark.id}
                          bookmark={bookmark}
                          folderId={folder.id}
                          isDragging={draggingId === bookmark.id}
                          dropEdge={
                            dropTarget?.folderId === folder.id &&
                            dropTarget.bookmarkId === bookmark.id
                              ? dropTarget.position ?? null
                              : null
                          }
                          onDragStart={handleDragStart}
                          onDragOver={handleRowDragOver}
                          onDrop={handleRowDrop}
                          onDragEnd={handleDragEnd}
                          onEdit={openEditBookmark}
                          onDelete={openDeleteBookmark}
                        />
                      ))
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        ))}
      </div>

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => setModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {modal.type === "delete" ? (
              <div className="flex flex-col gap-4">
                <h3 className="text-base font-semibold text-foreground">
                  删除{modal.isFolder ? "书签组" : "书签"}
                </h3>
                <p className="text-sm text-muted-foreground">
                  确定要删除 <strong>{modal.title}</strong>
                  {modal.isFolder ? " 及其中的所有书签" : ""}吗？此操作无法撤销。
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="rounded-lg border border-border px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConfirm()}
                    className="rounded-lg bg-destructive px-3.5 py-1.5 text-sm font-medium text-white hover:opacity-90"
                  >
                    删除
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <h3 className="text-base font-semibold text-foreground">
                  {modal.type === "create-folder"
                    ? "新建书签组"
                    : modal.type === "create-bookmark"
                      ? `在 ${modal.folderTitle} 新建书签`
                      : modal.type === "rename-folder"
                        ? "重命名书签组"
                        : "编辑书签"}
                </h3>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    名称
                  </label>
                  <input
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder={
                      modal.type === "create-folder" ? "例如：工具 / 阅读" : "输入名称"
                    }
                    autoFocus
                    required={
                      modal.type === "create-folder" ||
                      modal.type === "rename-folder"
                    }
                    className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
                  />
                </div>
                {(modal.type === "create-bookmark" ||
                  modal.type === "edit-bookmark") && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      网址
                    </label>
                    <input
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://..."
                      required
                      className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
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
            )}
          </div>
        </div>
      )}
    </>
  )
}
