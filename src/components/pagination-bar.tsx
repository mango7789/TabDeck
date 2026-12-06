import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons"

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

export const PaginationBar = React.memo(function PaginationBar({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (next: number) => void
}) {
  const [inputVal, setInputVal] = React.useState(String(page))

  React.useEffect(() => {
    setInputVal(String(page))
  }, [page])

  React.useEffect(() => {
    if (totalPages <= 1) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        isEditableElement(e.target)
      ) {
        return
      }
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === "ArrowLeft" && page > 1) {
        e.preventDefault()
        onChange(page - 1)
      } else if (e.key === "ArrowRight" && page < totalPages) {
        e.preventDefault()
        onChange(page + 1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [page, totalPages, onChange])

  if (totalPages <= 1) return null

  const commit = () => {
    const parsed = parseInt(inputVal, 10)
    if (!Number.isNaN(parsed)) {
      const clamped = Math.min(totalPages, Math.max(1, parsed))
      onChange(clamped)
      setInputVal(String(clamped))
    } else {
      setInputVal(String(page))
    }
  }

  return (
    <div className="flex justify-center pt-1">
      <div className="inline-flex items-center gap-1 rounded-2xl border border-border bg-card px-2 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(1)}
          title="第一页"
          className="rounded-xl px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-35"
        >
          首页
        </button>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(Math.max(1, page - 1))}
          aria-label="上一页"
          title="上一页（←）"
          className="inline-flex h-7 items-center gap-1 rounded-xl px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronLeftIcon size={13} />
          上一页
        </button>

        <div className="flex items-center gap-1 px-1.5 text-xs text-muted-foreground tabular-nums">
          <input
            type="text"
            inputMode="numeric"
            aria-label="输入页码"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commit()
                e.currentTarget.blur()
              }
            }}
            className="h-6 w-11 rounded-lg border border-border bg-background/90 px-1 text-center text-xs font-medium text-foreground outline-none focus:border-primary/55"
          />
          <span>/</span>
          <span>{totalPages}</span>
        </div>

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(Math.min(totalPages, page + 1))}
          aria-label="下一页"
          title="下一页（→）"
          className="inline-flex h-7 items-center gap-1 rounded-xl px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-35"
        >
          下一页
          <ChevronRightIcon size={13} />
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(totalPages)}
          title="最后一页"
          className="rounded-xl px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-35"
        >
          末页
        </button>
      </div>
    </div>
  )
})
