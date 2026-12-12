import * as React from "react"
import {
  BookmarkIcon,
  EditIcon,
  FolderIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UnlockIcon,
} from "@/components/icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import { EmptyState } from "@/components/ui/empty-state"
import { Modal } from "@/components/ui/modal"
import {
  OpenStatusBadge,
  useIsUrlOpen,
} from "@/components/ui/open-status-badge"
import { SearchInput } from "@/components/ui/search-input"
import { TintedCard } from "@/components/ui/tinted-card"
import { fuzzyScorePrepared, prepareFuzzyQuery } from "@/lib/fuzzy-match"
import { distributeMasonry, useResponsiveCols } from "@/lib/layout"
import { openSmartLink } from "@/lib/open-or-focus-tab"
import { cn } from "@/lib/utils"
import {
  useChromeBookmarksStore,
  type SimpleBookmark,
  type SimpleFolder,
} from "@/stores/chrome-bookmarks-store"
import { useLockStore } from "@/stores/lock-store"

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

interface FolderCardEntry {
  folder: SimpleFolder
  editable: boolean
  isLocked: boolean
  isRevealed: boolean
  isHidden: boolean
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
  onDragStart: (e: React.DragEvent, bookmarkId: string) => void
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
  const isOpen = useIsUrlOpen(bookmark.url, { matchSiteEntry: true })

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, bookmark.id)}
      onDragOver={(e) => onDragOver(e, folderId, bookmark.id)}
      onDrop={(e) => onDrop(e, folderId, bookmark.id)}
      onDragEnd={onDragEnd}
      className={cn(
        "group relative flex h-[34px] shrink-0 cursor-grab items-center gap-1.5 rounded-lg pr-2 pl-4 transition-colors active:cursor-grabbing hover:bg-accent/80",
        isDragging && "opacity-40"
      )}
    >
      {dropEdge === "before" && (
        <div className="pointer-events-none absolute top-0 right-2 left-4 h-0.5 rounded-full bg-primary" />
      )}
      {dropEdge === "after" && (
        <div className="pointer-events-none absolute right-2 bottom-0 left-4 h-0.5 rounded-full bg-primary" />
      )}
      {isOpen && (
        <OpenStatusBadge className="absolute top-1/2 left-[4px] -translate-y-1/2" />
      )}
      <a
        href={bookmark.url}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        onClick={(e) =>
          openSmartLink(e, bookmark.url, {
            preferExistingTab: true,
            matchSiteEntry: true,
          })
        }
        className="flex min-w-0 flex-1 items-center gap-2.5 outline-none"
      >
        <SimpleFavicon url={bookmark.url} title={bookmark.title} size={16} />
        <span className="min-w-0 truncate text-[13.5px] text-foreground">
          {bookmark.title}
        </span>
      </a>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          title="编辑书签"
          aria-label="编辑书签"
          onClick={() => onEdit(bookmark)}
          className="td-icon-btn hidden group-hover:inline-flex"
        >
          <EditIcon size={13} />
        </button>
        <button
          type="button"
          title="删除书签"
          aria-label="删除书签"
          onClick={() => onDelete(bookmark)}
          className="td-icon-btn td-icon-btn-danger hidden group-hover:inline-flex"
        >
          <TrashIcon size={13} />
        </button>
      </div>
    </div>
  )
})

export function SimpleBookmarksGrid() {
  const folders = useChromeBookmarksStore((s) => s.folders)
  const looseBookmarks = useChromeBookmarksStore((s) => s.looseBookmarks)
  const loading = useChromeBookmarksStore((s) => s.loading)
  const createBookmark = useChromeBookmarksStore((s) => s.createBookmark)
  const createFolder = useChromeBookmarksStore((s) => s.createFolder)
  const updateNode = useChromeBookmarksStore((s) => s.updateNode)
  const removeNode = useChromeBookmarksStore((s) => s.removeNode)
  const moveBookmark = useChromeBookmarksStore((s) => s.moveBookmark)

  const lockedFolders = useLockStore((s) => s.lockedBookmarkFolders)
  const revealedFolders = useLockStore((s) => s.revealedBookmarkFolders)
  const toggleFolderLock = useLockStore((s) => s.toggleBookmarkFolderLock)
  const toggleRevealFolder = useLockStore((s) => s.toggleRevealBookmarkFolder)

  const colCount = useResponsiveCols(4)
  const [query, setQuery] = React.useState("")
  const deferredQuery = React.useDeferredValue(query)

  const [modal, setModal] = React.useState<ModalState>(null)
  const [titleInput, setTitleInput] = React.useState("")
  const [urlInput, setUrlInput] = React.useState("")
  const [folderLockChecked, setFolderLockChecked] = React.useState(false)

  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [dropTarget, setDropTarget] = React.useState<DropTarget | null>(null)
  const draggingIdRef = React.useRef(draggingId)
  draggingIdRef.current = draggingId
  const dropTargetRef = React.useRef(dropTarget)
  dropTargetRef.current = dropTarget

  const openCreateFolder = React.useCallback(() => {
    setTitleInput("")
    setUrlInput("")
    setModal({ type: "create-folder" })
  }, [])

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

  const openRenameFolder = React.useCallback(
    (folder: SimpleFolder) => {
      setTitleInput(folder.title)
      setUrlInput("")
      setFolderLockChecked(
        useLockStore.getState().lockedBookmarkFolders.includes(folder.id)
      )
      setModal({ type: "rename-folder", folder })
    },
    []
  )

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
      if (draggingIdRef.current === bookmarkId) {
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
    []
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
      const draggedId =
        draggingIdRef.current || e.dataTransfer.getData("text/plain")
      const curDrop = dropTargetRef.current
      const pos =
        curDrop?.bookmarkId === bookmarkId
          ? curDrop.position ?? "before"
          : "before"
      setDraggingId(null)
      setDropTarget(null)
      if (draggedId && draggedId !== bookmarkId) {
        void moveBookmark(draggedId, folderId, bookmarkId, pos)
      }
    },
    [moveBookmark]
  )

  const handleCardDrop = React.useCallback(
    (e: React.DragEvent, folderId: string) => {
      e.preventDefault()
      const draggedId =
        draggingIdRef.current || e.dataTransfer.getData("text/plain")
      setDraggingId(null)
      setDropTarget(null)
      if (draggedId) {
        void moveBookmark(draggedId, folderId)
      }
    },
    [moveBookmark]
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
      const clean = titleInput.trim()
      if (!clean) return
      if (clean !== modal.folder.title) {
        await updateNode(modal.folder.id, { title: clean })
      }
      const currentlyLocked = lockedFolders.includes(modal.folder.id)
      if (currentlyLocked !== folderLockChecked) {
        await toggleFolderLock(modal.folder.id)
      }
    }
    setModal(null)
  }

  const handleDeleteConfirm = async () => {
    if (!modal || modal.type !== "delete") return
    await removeNode(modal.id, modal.isFolder)
    setModal(null)
  }

  const lockedSet = React.useMemo(() => new Set(lockedFolders), [lockedFolders])
  const revealedSet = React.useMemo(
    () => new Set(revealedFolders),
    [revealedFolders]
  )

  const { allCards, visibleCards, totalBookmarkCount } = React.useMemo(() => {
    const base: FolderCardEntry[] = folders.map((folder) => {
      const isLocked = lockedSet.has(folder.id)
      const isRevealed = revealedSet.has(folder.id)
      return {
        folder,
        editable: true,
        isLocked,
        isRevealed,
        isHidden: isLocked && !isRevealed,
      }
    })

    if (looseBookmarks.length > 0) {
      base.push({
        folder: { id: "1", title: "其他书签", bookmarks: looseBookmarks },
        editable: false,
        isLocked: false,
        isRevealed: false,
        isHidden: false,
      })
    }

    // 已上锁书签组排在末尾，与收藏面板保持一致
    base.sort((a, b) => (a.isLocked ? 1 : 0) - (b.isLocked ? 1 : 0))

    let bmSum = 0
    for (const c of base) {
      bmSum += c.folder.bookmarks.length
    }

    const tokens = prepareFuzzyQuery(deferredQuery)
    if (tokens.length === 0) {
      return {
        allCards: base,
        visibleCards: base,
        totalBookmarkCount: bmSum,
      }
    }

    const filtered: FolderCardEntry[] = []
    for (const entry of base) {
      // 隐私保护：处于遮罩态的上锁分组不参与搜索，防止内容泄露
      if (entry.isHidden) continue
      const folderMatched =
        fuzzyScorePrepared(tokens, [entry.folder.title]) > 0
      const matchedBookmarks = folderMatched
        ? entry.folder.bookmarks
        : entry.folder.bookmarks.filter(
            (b) =>
              fuzzyScorePrepared(tokens, [b.title, b.url, entry.folder.title]) >
              0
          )
      if (folderMatched || matchedBookmarks.length > 0) {
        filtered.push({
          ...entry,
          folder: { ...entry.folder, bookmarks: matchedBookmarks },
        })
      }
    }

    return {
      allCards: base,
      visibleCards: filtered,
      totalBookmarkCount: bmSum,
    }
  }, [folders, looseBookmarks, lockedSet, revealedSet, deferredQuery])

  const columns = React.useMemo(
    () =>
      distributeMasonry(
        visibleCards,
        colCount,
        (c) => 2 + Math.min(5, Math.max(1, c.folder.bookmarks.length))
      ),
    [visibleCards, colCount]
  )

  if (loading) return null

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="搜索书签"
        />
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {allCards.length} 组 · {totalBookmarkCount} 个书签
          </span>
          <button
            type="button"
            onClick={openCreateFolder}
            className="td-btn"
          >
            <FolderIcon size={14} />
            新建书签组
          </button>
        </div>
      </div>

      {allCards.length === 0 ? (
        <EmptyState
          icon={<BookmarkIcon size={18} />}
          title="书签栏暂时为空"
          description="点击右上角「新建书签组」创建分组，或在浏览器中直接添加书签"
          action={
            <button
              type="button"
              onClick={openCreateFolder}
              className="td-btn-primary"
            >
              <PlusIcon size={14} />
              新建书签组
            </button>
          }
        />
      ) : visibleCards.length === 0 ? (
        <EmptyState
          icon={<SearchIcon size={18} />}
          title={
            <>
              没有匹配 <strong className="font-semibold">{query.trim()}</strong>{" "}
              的书签
            </>
          }
          description="试试简短关键词，或先解锁已隐藏的书签组"
        />
      ) : (
        <div
          className="grid items-start gap-4"
          style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
        >
          {columns.map((colCards, colIdx) => (
            <div key={colIdx} className="flex min-w-0 flex-col gap-4">
              {colCards.map(
                ({ folder, editable, isLocked, isRevealed, isHidden }) => {
                  const isCardDropHover =
                    !isHidden &&
                    draggingId !== null &&
                    dropTarget?.folderId === folder.id &&
                    !dropTarget.bookmarkId
                  return (
                    <TintedCard
                      key={folder.id}
                      sampleUrl={folder.bookmarks[0]?.url ?? ""}
                      fallbackKey={folder.title || folder.id}
                      disableFaviconTint={isHidden}
                      onDragOver={(e) => {
                        if (!isHidden) handleCardDragOver(e, folder.id)
                      }}
                      onDragLeave={(e) => {
                        if (
                          !e.currentTarget.contains(
                            e.relatedTarget as Node | null
                          )
                        ) {
                          setDropTarget((prev) =>
                            prev?.folderId === folder.id ? null : prev
                          )
                        }
                      }}
                      onDrop={(e) => {
                        if (!isHidden) handleCardDrop(e, folder.id)
                      }}
                      className={cn(
                        "group/card flex flex-col gap-2 px-3.5 py-4",
                        isCardDropHover &&
                          "border-primary/50 ring-2 ring-primary/20"
                      )}
                    >
                      <div className="flex h-7 items-center justify-between gap-2 pr-2 pl-4">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {isHidden && (
                            <LockIcon
                              size={13.5}
                              className="shrink-0 text-muted-foreground"
                            />
                          )}
                          <h2 className="truncate text-[13.5px] font-semibold text-foreground">
                            {folder.title}
                          </h2>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {folder.bookmarks.length}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          {isHidden ? (
                            <button
                              type="button"
                              title="展开查看"
                              aria-label="展开查看"
                              onClick={() => toggleRevealFolder(folder.id)}
                              className="td-icon-btn"
                            >
                              <LockIcon size={13.5} />
                            </button>
                          ) : editable ? (
                            <div
                              className={cn(
                                "flex items-center gap-0.5 transition-opacity",
                                isLocked && isRevealed
                                  ? "opacity-100"
                                  : "opacity-0 group-hover/card:opacity-100"
                              )}
                            >
                              <button
                                type="button"
                                title="在此组新建书签"
                                aria-label="在此组新建书签"
                                onClick={() => openCreateBookmark(folder)}
                                className="td-icon-btn"
                              >
                                <PlusIcon size={13} />
                              </button>
                              <button
                                type="button"
                                title="编辑书签组"
                                aria-label="编辑书签组"
                                onClick={() => openRenameFolder(folder)}
                                className="td-icon-btn"
                              >
                                <EditIcon size={13} />
                              </button>
                              <button
                                type="button"
                                title={isLocked ? "锁上隐藏" : "上锁隐藏此组"}
                                aria-label={
                                  isLocked ? "锁上隐藏" : "上锁隐藏此组"
                                }
                                onClick={() => {
                                  if (isLocked) {
                                    toggleRevealFolder(folder.id)
                                  } else {
                                    void toggleFolderLock(folder.id)
                                  }
                                }}
                                className={cn(
                                  "td-icon-btn",
                                  isLocked && "text-primary hover:text-primary"
                                )}
                              >
                                {isLocked ? (
                                  <UnlockIcon size={13} />
                                ) : (
                                  <LockIcon size={13} />
                                )}
                              </button>
                              <button
                                type="button"
                                title="删除书签组"
                                aria-label="删除书签组"
                                onClick={() => openDeleteFolder(folder)}
                                className="td-icon-btn td-icon-btn-danger"
                              >
                                <TrashIcon size={13} />
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {isHidden ? (
                        <div
                          style={{
                            height: `${(() => {
                              const n = Math.min(
                                5,
                                Math.max(1, folder.bookmarks.length)
                              )
                              return n * 34 + (n - 1) * 2
                            })()}px`,
                          }}
                          className="flex w-full items-center justify-center rounded-xl bg-muted/35 text-muted-foreground/40 select-none"
                          aria-hidden="true"
                        >
                          <LockIcon size={26} />
                        </div>
                      ) : (
                        <div className="no-scrollbar flex max-h-[178px] flex-col gap-0.5 overflow-y-auto">
                          {folder.bookmarks.length === 0 ? (
                            <p className="px-2 py-2.5 text-xs text-muted-foreground">
                              可拖拽书签到此处，或点击右上角 + 添加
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
                      )}
                    </TintedCard>
                  )
                }
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        onConfirm={
          modal?.type === "delete"
            ? () => void handleDeleteConfirm()
            : undefined
        }
        title={
          !modal
            ? ""
            : modal.type === "delete"
              ? `删除${modal.isFolder ? "书签组" : "书签"}`
              : modal.type === "create-folder"
                ? "新建书签组"
                : modal.type === "create-bookmark"
                  ? `在「${modal.folderTitle}」新建书签`
                  : modal.type === "rename-folder"
                    ? "编辑书签组"
                    : "编辑书签"
        }
      >
        {modal?.type === "delete" ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <p className="text-[13.5px] leading-snug font-medium break-all text-foreground">
                {modal.title}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {modal.isFolder
                  ? "同步删除该组及全部书签，无法撤销"
                  : "同步从书签栏删除，无法撤销"}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="td-btn"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteConfirm()}
                className="td-btn-danger"
              >
                删除
              </button>
            </div>
          </div>
        ) : modal ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                名称
              </label>
              <input
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder={
                  modal.type === "create-folder" ? "书签组名称" : "名称"
                }
                autoFocus
                required={
                  modal.type === "create-folder" ||
                  modal.type === "rename-folder"
                }
                className="td-input"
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
                  className="td-input"
                />
              </div>
            )}
            {modal.type === "rename-folder" && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5 select-none">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[13px] font-medium text-foreground">
                    默认隐私上锁
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    排在末尾并默认遮罩隐藏
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={folderLockChecked}
                  onChange={(e) => setFolderLockChecked(e.target.checked)}
                  className="size-4 accent-primary"
                />
              </label>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="td-btn"
              >
                取消
              </button>
              <button type="submit" className="td-btn-primary">
                保存
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  )
}
