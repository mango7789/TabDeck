import * as React from "react"
import {
  DownloadIcon,
  EditIcon,
  ExternalLinkIcon,
  FolderIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
  UnlockIcon,
  UploadIcon,
} from "@/components/icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import {
  DropdownSelect,
  type SelectOption,
} from "@/components/ui/dropdown-select"
import { EmptyState } from "@/components/ui/empty-state"
import { Modal } from "@/components/ui/modal"
import {
  OpenStatusBadge,
  useIsUrlOpen,
} from "@/components/ui/open-status-badge"
import { SearchInput } from "@/components/ui/search-input"
import { cleanPageTitle } from "@/lib/clean-title"
import { useFaviconTint } from "@/lib/favicon-tint"
import { fuzzyScorePrepared, prepareFuzzyQuery } from "@/lib/fuzzy-match"
import { distributeMasonry, useResponsiveCols } from "@/lib/layout"
import { openSmartLink } from "@/lib/open-or-focus-tab"
import { cn, extractHostFast, getCardTintClass } from "@/lib/utils"
import { useLockStore } from "@/stores/lock-store"
import {
  canonicalizeOpenUrl,
  useOpenTabsStore,
} from "@/stores/open-tabs-store"
import {
  getEffectiveStarFolder,
  inferStarFolder,
  useStarredStore,
  type StarredItem,
} from "@/stores/starred-store"

function StarGroupSection({
  groupName,
  sampleUrl,
  isHidden,
  isCardDropHover,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}: {
  groupName: string
  sampleUrl: string
  isHidden: boolean
  isCardDropHover: boolean
  onDragOver: (e: React.DragEvent<HTMLElement>) => void
  onDragLeave: (e: React.DragEvent<HTMLElement>) => void
  onDrop: (e: React.DragEvent<HTMLElement>) => void
  children: React.ReactNode
}) {
  const hostKey = !isHidden && sampleUrl ? extractHostFast(sampleUrl) : ""
  const tintRgb = useFaviconTint(hostKey, isHidden ? "" : sampleUrl)

  return (
    <section
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      style={
        tintRgb
          ? ({ "--card-tint-rgb": tintRgb } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "td-card-interactive group/card flex flex-col gap-2 px-3.5 py-4",
        tintRgb ? "td-card-favicon-tint" : getCardTintClass(groupName),
        isCardDropHover && "border-primary/50 ring-2 ring-primary/20"
      )}
    >
      {children}
    </section>
  )
}

const StarItemRow = React.memo(function StarItemRow({
  item,
  groupName,
  isDragging,
  dropEdge,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onEdit,
  onRequestDelete,
}: {
  item: StarredItem
  groupName: string
  isDragging: boolean
  dropEdge: "before" | "after" | null
  onDragStart: (e: React.DragEvent, itemId: string) => void
  onDragOver: (
    e: React.DragEvent,
    groupName: string,
    itemId: string
  ) => void
  onDrop: (e: React.DragEvent, groupName: string, itemId: string) => void
  onDragEnd: () => void
  onEdit: (item: StarredItem) => void
  onRequestDelete: (item: StarredItem, groupName: string) => void
}) {
  const displayTitle = React.useMemo(
    () => cleanPageTitle(item.title),
    [item.title]
  )
  const isOpen = useIsUrlOpen(item.url)

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, item.id)}
      onDragOver={(e) => onDragOver(e, groupName, item.id)}
      onDrop={(e) => onDrop(e, groupName, item.id)}
      onDragEnd={onDragEnd}
      className={cn(
        "group relative flex shrink-0 cursor-grab gap-1.5 rounded-lg pr-2 pl-4 transition-colors active:cursor-grabbing hover:bg-accent/80",
        item.note ? "items-start py-1.5" : "h-[34px] items-center",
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
        <OpenStatusBadge
          className={cn(
            "absolute left-[4px]",
            item.note ? "top-[16px] -translate-y-1/2" : "top-1/2 -translate-y-1/2"
          )}
        />
      )}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        onClick={(e) =>
          openSmartLink(e, item.url, { preferExistingTab: true })
        }
        className={cn(
          "flex min-w-0 flex-1 gap-2.5 outline-none",
          item.note ? "items-start" : "items-center"
        )}
      >
        <div className={cn("shrink-0", item.note && "mt-0.5")}>
          <SimpleFavicon url={item.url} title={displayTitle} size={16} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13.5px] text-foreground">
            {displayTitle}
          </span>
          {item.note && (
            <span className="truncate text-xs text-muted-foreground">
              {item.note}
            </span>
          )}
        </div>
      </a>

      <div className="flex h-6 shrink-0 items-center">
        <div className="hidden items-center gap-0.5 group-hover:flex">
          <button
            type="button"
            title="编辑页面 / 备注 / 分组"
            aria-label="编辑页面"
            onClick={() => onEdit(item)}
            className="td-icon-btn"
          >
            <EditIcon size={13} />
          </button>
          <button
            type="button"
            title="取消收藏"
            aria-label="取消收藏"
            onClick={() => onRequestDelete(item, groupName)}
            className="td-icon-btn td-icon-btn-danger"
          >
            <TrashIcon size={13} />
          </button>
        </div>
      </div>
    </div>
  )
})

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
  const noticeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const [backupNotice, setBackupNotice] = React.useState<string | null>(null)

  const showNotice = React.useCallback((msg: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    setBackupNotice(msg)
    noticeTimerRef.current = setTimeout(() => setBackupNotice(null), 2600)
  }, [])

  React.useEffect(
    () => () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    },
    []
  )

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
    a.download = `tabdeck-collections-${new Date().toISOString().slice(0, 10)}.json`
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
      showNotice(`已导入 ${added} 条新页面`)
    } catch {
      showNotice("导入失败：JSON 格式无效")
    }
  }

  const colCount = useResponsiveCols(3)
  const [query, setQuery] = React.useState("")
  const deferredQuery = React.useDeferredValue(query)

  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [dropTarget, setDropTarget] = React.useState<{
    folder: string
    itemId?: string
    position?: "before" | "after"
  } | null>(null)
  const draggingIdRef = React.useRef(draggingId)
  draggingIdRef.current = draggingId
  const dropTargetRef = React.useRef(dropTarget)
  dropTargetRef.current = dropTarget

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
  const [folderLockChecked, setFolderLockChecked] = React.useState(false)

  const [title, setTitle] = React.useState("")
  const [url, setUrl] = React.useState("")
  const [folder, setFolder] = React.useState("")
  const [note, setNote] = React.useState("")

  const folderOptions = React.useMemo<SelectOption[]>(() => {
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

  const lockedSet = React.useMemo(
    () => new Set(lockedStarFolders),
    [lockedStarFolders]
  )
  const revealedSet = React.useMemo(
    () => new Set(revealedStarFolders),
    [revealedStarFolders]
  )

  const grouped = React.useMemo(() => {
    const tokens = prepareFuzzyQuery(deferredQuery)
    const hasQuery = tokens.length > 0

    const map = new Map<string, StarredItem[]>()
    if (!hasQuery) {
      for (const cf of customFolders) {
        map.set(cf, [])
      }
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!
      const key = getEffectiveStarFolder(item)
      const isHidden = lockedSet.has(key) && !revealedSet.has(key)
      // 隐私保护：遮罩状态下的上锁文件夹不参与模糊检索
      if (hasQuery) {
        if (isHidden) continue
        if (
          fuzzyScorePrepared(tokens, [item.title, item.url, key, item.note]) <=
          0
        ) {
          continue
        }
      }
      const list = map.get(key)
      if (list) list.push(item)
      else map.set(key, [item])
    }

    return Array.from(map.entries()).sort(([a], [b]) => {
      const aLocked = lockedSet.has(a) ? 1 : 0
      const bLocked = lockedSet.has(b) ? 1 : 0
      if (aLocked !== bLocked) return aLocked - bLocked
      if (a === "未分类") return 1
      if (b === "未分类") return -1
      return 0
    })
  }, [items, customFolders, deferredQuery, lockedSet, revealedSet])

  const columns = React.useMemo(
    () =>
      distributeMasonry(
        grouped,
        colCount,
        (entry) => 2 + Math.min(5, Math.max(1, entry[1].length))
      ),
    [grouped, colCount]
  )

  const openAdd = React.useCallback((presetFolder = "未分类") => {
    setEditing(null)
    setTitle("")
    setUrl("")
    setFolder(presetFolder || "未分类")
    setNote("")
    setAddOpen(true)
  }, [])

  const openEdit = React.useCallback((item: StarredItem) => {
    setEditing(item)
    setTitle(item.title)
    setUrl(item.url)
    setFolder(getEffectiveStarFolder(item))
    setNote(item.note ?? "")
    setAddOpen(true)
  }, [])

  const handleRequestDeleteItem = React.useCallback(
    (item: StarredItem, groupName: string) => {
      setConfirmDelete({
        kind: "item",
        id: item.id,
        title: cleanPageTitle(item.title),
        folder: groupName,
      })
    },
    []
  )

  const handleDragStart = React.useCallback(
    (e: React.DragEvent, itemId: string) => {
      e.dataTransfer.effectAllowed = "move"
      e.dataTransfer.setData("text/plain", itemId)
      setDraggingId(itemId)
    },
    []
  )

  const handleRowDragOver = React.useCallback(
    (e: React.DragEvent, groupName: string, itemId: string) => {
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = "move"
      if (draggingIdRef.current === itemId) {
        setDropTarget(null)
        return
      }
      const rect = e.currentTarget.getBoundingClientRect()
      const position: "before" | "after" =
        e.clientY - rect.top < rect.height / 2 ? "before" : "after"
      setDropTarget((prev) =>
        prev?.folder === groupName &&
        prev.itemId === itemId &&
        prev.position === position
          ? prev
          : { folder: groupName, itemId, position }
      )
    },
    []
  )

  const handleRowDrop = React.useCallback(
    (e: React.DragEvent, groupName: string, itemId: string) => {
      e.preventDefault()
      e.stopPropagation()
      const draggedId =
        draggingIdRef.current || e.dataTransfer.getData("text/plain")
      const curDrop = dropTargetRef.current
      const pos =
        curDrop?.itemId === itemId
          ? curDrop.position ?? "before"
          : "before"
      setDraggingId(null)
      setDropTarget(null)
      if (draggedId && draggedId !== itemId) {
        void moveStar(draggedId, groupName, itemId, pos)
      }
    },
    [moveStar]
  )

  const handleDragEnd = React.useCallback(() => {
    setDraggingId(null)
    setDropTarget(null)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!url.trim()) return
    const fallbackTitle =
      title.trim() || extractHostFast(url.trim()) || url.trim()
    const targetFolder =
      folder.trim() || inferStarFolder(url.trim()) || "未分类"
    if (editing) {
      await updateStar(editing.id, {
        title: fallbackTitle,
        url,
        folder: targetFolder,
        note,
      })
    } else {
      await addStar({
        title: fallbackTitle,
        url,
        folder: targetFolder,
        note,
      })
    }
    setAddOpen(false)
    setEditing(null)
  }

  const handleFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = folderNameInput.trim()
    if (!folderModal || !clean) return
    if (folderModal.mode === "create") {
      await addFolder(clean)
      if (folderLockChecked && !lockedSet.has(clean)) {
        await toggleStarFolderLock(clean)
      }
    } else {
      const targetName = clean
      if (clean !== folderModal.oldName) {
        await renameFolder(folderModal.oldName, clean)
      }
      const currentlyLocked = useLockStore
        .getState()
        .lockedStarFolders.includes(targetName)
      if (currentlyLocked !== folderLockChecked) {
        await toggleStarFolderLock(targetName)
      }
    }
    setFolderModal(null)
    setFolderNameInput("")
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="搜索收藏"
        />
        <div className="flex flex-wrap items-center gap-2">
          {backupNotice && (
            <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              {backupNotice}
            </span>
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
            title="导出收藏备份 JSON"
            className="td-btn text-muted-foreground hover:text-foreground"
          >
            <DownloadIcon size={14} />
            导出
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="从 JSON 导入收藏页面"
            className="td-btn text-muted-foreground hover:text-foreground"
          >
            <UploadIcon size={14} />
            导入
          </button>
          <button
            type="button"
            onClick={() => {
              setFolderNameInput("")
              setFolderLockChecked(false)
              setFolderModal({ mode: "create" })
            }}
            className="td-btn"
          >
            <FolderIcon size={14} />
            新建分组
          </button>
          <button
            type="button"
            onClick={() => openAdd()}
            className="td-btn-primary"
          >
            <PlusIcon size={14} />
            添加页面
          </button>
        </div>
      </div>

      {grouped.length === 0 ? (
        items.length === 0 ? (
          <EmptyState
            icon={<StarIcon size={18} />}
            title="还没有收藏任何页面"
            description="可在标签页、历史记录或浏览器工具栏中一键收藏，也可使用快捷键 Option + S 快速收藏当前网页"
            action={
              <button
                type="button"
                onClick={() => openAdd()}
                className="td-btn-primary"
              >
                <PlusIcon size={14} />
                手动添加页面
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={<SearchIcon size={18} />}
            title={
              <>
                没有匹配{" "}
                <strong className="font-semibold">{query.trim()}</strong>{" "}
                的收藏页面
              </>
            }
            description="支持标题、网址、备注和分组名称检索（上锁隐藏分组不会在展开前被检索）"
          />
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
                const isLocked = lockedSet.has(groupName)
                const isRevealed = revealedSet.has(groupName)
                const isHidden = isLocked && !isRevealed
                const isCardDropHover =
                  !isHidden &&
                  draggingId !== null &&
                  dropTarget?.folder === groupName &&
                  !dropTarget.itemId

                return (
                  <StarGroupSection
                    key={groupName}
                    groupName={groupName}
                    sampleUrl={groupItems[0]?.url ?? ""}
                    isHidden={isHidden}
                    isCardDropHover={isCardDropHover}
                    onDragOver={(e) => {
                      if (isHidden) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = "move"
                      setDropTarget((prev) =>
                        prev?.folder === groupName && !prev.itemId
                          ? prev
                          : { folder: groupName }
                      )
                    }}
                    onDragLeave={(e) => {
                      if (
                        !e.currentTarget.contains(
                          e.relatedTarget as Node | null
                        )
                      ) {
                        setDropTarget((prev) =>
                          prev?.folder === groupName ? null : prev
                        )
                      }
                    }}
                    onDrop={(e) => {
                      if (isHidden) return
                      e.preventDefault()
                      const draggedId =
                        draggingId || e.dataTransfer.getData("text/plain")
                      setDraggingId(null)
                      setDropTarget(null)
                      if (draggedId) {
                        void moveStar(draggedId, groupName)
                      }
                    }}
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
                          {groupName}
                        </h2>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {groupItems.length}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        {isHidden ? (
                          <button
                            type="button"
                            title="展开查看"
                            aria-label="展开查看"
                            onClick={() => toggleRevealStarFolder(groupName)}
                            className="td-icon-btn"
                          >
                            <LockIcon size={13.5} />
                          </button>
                        ) : (
                          <div
                            className={cn(
                              "flex items-center gap-0.5 transition-opacity",
                              isLocked && isRevealed
                                ? "opacity-100"
                                : "opacity-0 group-hover/card:opacity-100"
                            )}
                          >
                            {groupItems.length > 0 && (
                              <button
                                type="button"
                                title="打开全部"
                                aria-label="打开全部"
                                onClick={() => {
                                  if (
                                    typeof chrome === "undefined" ||
                                    !chrome.tabs?.create
                                  ) {
                                    return
                                  }
                                  const openSet =
                                    useOpenTabsStore.getState().openUrlSet
                                  const toOpen = groupItems.filter((it) => {
                                    const key = canonicalizeOpenUrl(it.url)
                                    return !key || !openSet.has(key)
                                  })
                                  if (toOpen.length === 0) {
                                    const firstKey = canonicalizeOpenUrl(
                                      groupItems[0]!.url
                                    )
                                    const match = useOpenTabsStore
                                      .getState()
                                      .tabs.find(
                                        (t) =>
                                          canonicalizeOpenUrl(t.url) ===
                                          firstKey
                                      )
                                    if (match) {
                                      void chrome.tabs.update(match.id, {
                                        active: true,
                                      })
                                    }
                                    return
                                  }
                                  for (let i = 0; i < toOpen.length; i++) {
                                    void chrome.tabs.create({
                                      url: toOpen[i]!.url,
                                      active: false,
                                    })
                                  }
                                }}
                                className="td-icon-btn"
                              >
                                <ExternalLinkIcon size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              title="添加到此分组"
                              aria-label="添加到此分组"
                              onClick={() => openAdd(groupName)}
                              className="td-icon-btn"
                            >
                              <PlusIcon size={13} />
                            </button>
                            <button
                              type="button"
                              title="编辑分组"
                              aria-label="编辑分组"
                              onClick={() => {
                                setFolderNameInput(groupName)
                                setFolderLockChecked(isLocked)
                                setFolderModal({
                                  mode: "rename",
                                  oldName: groupName,
                                })
                              }}
                              className="td-icon-btn"
                            >
                              <EditIcon size={13} />
                            </button>
                            <button
                              type="button"
                              title={isLocked ? "锁上隐藏" : "上锁隐藏此分组"}
                              aria-label={
                                isLocked ? "锁上隐藏" : "上锁隐藏此分组"
                              }
                              onClick={() => {
                                if (isLocked) {
                                  toggleRevealStarFolder(groupName)
                                } else {
                                  void toggleStarFolderLock(groupName)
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
                            {isCustom && (
                              <button
                                type="button"
                                title="移除自定义分组"
                                aria-label="移除自定义分组"
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: "folder",
                                    name: groupName,
                                  })
                                }
                                className="td-icon-btn td-icon-btn-danger"
                              >
                                <TrashIcon size={13} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {isHidden ? (
                      <div
                        style={{
                          height: `${(() => {
                            const n = Math.min(
                              5,
                              Math.max(1, groupItems.length)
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
                        {groupItems.length === 0 ? (
                          <p className="px-2 py-2.5 text-xs text-muted-foreground">
                            可拖拽页面到此处，或点击右上角 + 添加
                          </p>
                        ) : (
                          groupItems.map((item) => (
                            <StarItemRow
                              key={item.id}
                              item={item}
                              groupName={groupName}
                              isDragging={draggingId === item.id}
                              dropEdge={
                                dropTarget?.folder === groupName &&
                                dropTarget.itemId === item.id
                                  ? dropTarget.position ?? null
                                  : null
                              }
                              onDragStart={handleDragStart}
                              onDragOver={handleRowDragOver}
                              onDrop={handleRowDrop}
                              onDragEnd={handleDragEnd}
                              onEdit={openEdit}
                              onRequestDelete={handleRequestDeleteItem}
                            />
                          ))
                        )}
                      </div>
                    )}
                  </StarGroupSection>
                )
              })}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false)
          setEditing(null)
        }}
        title={editing ? "编辑收藏" : "添加收藏"}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              网址
            </label>
            <input
              value={url}
              onChange={(e) => {
                const next = e.target.value
                setUrl(next)
                if (!editing && folder === "未分类") {
                  const inferred = inferStarFolder(next)
                  if (inferred !== "未分类") setFolder(inferred)
                }
              }}
              placeholder="https://..."
              autoFocus={!editing}
              required
              className="td-input"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              标题
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="选填"
              autoFocus={Boolean(editing)}
              className="td-input"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              分组
            </label>
            <DropdownSelect
              value={folder}
              options={folderOptions}
              onChange={setFolder}
              placeholder="选择分组"
              creatable
              createLabel="新建分组"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              备注
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="选填"
              className="td-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setAddOpen(false)
                setEditing(null)
              }}
              className="td-btn"
            >
              取消
            </button>
            <button type="submit" className="td-btn-primary">
              保存
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(folderModal)}
        onClose={() => setFolderModal(null)}
        title={
          folderModal?.mode === "create" ? "新建收藏分组" : "编辑收藏分组"
        }
      >
        <form onSubmit={handleFolderSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              分组名称
            </label>
            <input
              value={folderNameInput}
              onChange={(e) => setFolderNameInput(e.target.value)}
              placeholder="分组名称"
              autoFocus
              required
              className="td-input"
            />
          </div>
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
          <div className="flex justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setFolderModal(null)}
              className="td-btn"
            >
              取消
            </button>
            <button type="submit" className="td-btn-primary">
              确定
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={
          confirmDelete
            ? () => {
                void (async () => {
                  if (confirmDelete.kind === "folder") {
                    await deleteFolder(confirmDelete.name)
                  } else {
                    await removeStar(confirmDelete.id)
                  }
                  setConfirmDelete(null)
                })()
              }
            : undefined
        }
        title={
          confirmDelete?.kind === "folder" ? "移除分组" : "取消收藏"
        }
      >
        {confirmDelete && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <p className="text-[13.5px] leading-snug font-medium break-all text-foreground">
                {confirmDelete.kind === "folder"
                  ? confirmDelete.name
                  : confirmDelete.title}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {confirmDelete.kind === "folder"
                  ? "组内页面将归入未分类"
                  : `从「${confirmDelete.folder}」移除`}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="td-btn"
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
                className="td-btn-danger"
              >
                移除
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
