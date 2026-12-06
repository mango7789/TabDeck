import * as React from "react"
import { SimpleFavicon } from "@/components/simple-favicon"
import {
  DropdownSelect,
  type SelectOption,
} from "@/components/ui/dropdown-select"
import { Modal } from "@/components/ui/modal"
import { cleanPageTitle } from "@/lib/clean-title"
import {
  getEffectiveStarFolder,
  inferStarFolder,
  useStarredStore,
} from "@/stores/starred-store"

export function StarFolderPickerDialog() {
  const pending = useStarredStore((s) => s.pendingStar)
  const closePending = useStarredStore((s) => s.closePendingStar)
  const items = useStarredStore((s) => s.items)
  const customFolders = useStarredStore((s) => s.customFolders)
  const addStar = useStarredStore((s) => s.addStar)

  const [folder, setFolder] = React.useState("未分类")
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

  React.useEffect(() => {
    if (!pending) return
    setFolder(inferStarFolder(pending.url))
    setNote("")
  }, [pending])

  if (!pending) return null

  const cleanTitle = cleanPageTitle(pending.title || pending.url)
  const trimmedFolder = folder.trim() || "未分类"

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await addStar({
      title: cleanTitle,
      url: pending.url,
      folder: trimmedFolder,
      note: note.trim() || undefined,
    })
    closePending()
  }

  return (
    <Modal
      open={Boolean(pending)}
      onClose={closePending}
      title="加入收藏"
      description={
        <span className="mt-1 flex items-center gap-2 truncate">
          <SimpleFavicon url={pending.url} title={cleanTitle} size={14} />
          <span className="truncate">{cleanTitle}</span>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">
            所属分组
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
            备注（选填）
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="选填"
            className="td-input"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={closePending} className="td-btn">
            取消
          </button>
          <button type="submit" className="td-btn-primary">
            保存收藏
          </button>
        </div>
      </form>
    </Modal>
  )
}
