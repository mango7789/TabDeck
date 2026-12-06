import * as React from "react"
import { CloseIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

export function Modal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  maxWidth = "sm",
  children,
}: {
  open: boolean
  onClose: () => void
  onConfirm?: () => void
  title: string
  description?: React.ReactNode
  maxWidth?: "sm" | "md"
  children: React.ReactNode
}) {
  const dialogRef = React.useRef<HTMLDivElement | null>(null)
  const onCloseRef = React.useRef(onClose)
  const onConfirmRef = React.useRef(onConfirm)
  onCloseRef.current = onClose
  onConfirmRef.current = onConfirm

  React.useEffect(() => {
    if (!open) return

    // 若当前焦点仍在弹窗外部（如刚点击的背景行按钮），将焦点移入弹窗容器，防止 Enter 误触背景按钮
    const el = dialogRef.current
    if (el && !el.contains(document.activeElement)) {
      el.focus()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key === "Enter" && onConfirmRef.current) {
        // 若用户通过 Tab 聚焦到了弹窗内的某个按钮（如「取消」），保留按钮原生回车行为
        if (
          e.target instanceof HTMLButtonElement &&
          dialogRef.current?.contains(e.target)
        ) {
          return
        }
        e.preventDefault()
        e.stopPropagation()
        onConfirmRef.current()
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[3px] animate-in-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={cn(
          "w-full rounded-2xl border border-border bg-card p-5 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.22)] outline-none animate-in-dialog",
          maxWidth === "md" ? "max-w-md" : "max-w-sm"
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
              {title}
            </h3>
            {description && (
              <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {description}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            onClick={onClose}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <CloseIcon size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
