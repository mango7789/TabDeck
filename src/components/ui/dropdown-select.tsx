import * as React from "react"
import { CheckIcon, ChevronDownIcon, PlusIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

export interface SelectOption {
  value: string
  label: string
}

export function DropdownSelect({
  value,
  options,
  onChange,
  placeholder = "选择分组",
  placement = "bottom",
  creatable = false,
  createLabel = "新建分组",
  createPlaceholder = "分组名称",
}: {
  value: string
  options: readonly SelectOption[]
  onChange: (next: string) => void
  placeholder?: string
  placement?: "bottom" | "top"
  creatable?: boolean
  createLabel?: string
  createPlaceholder?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [creating, setCreating] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const createInputRef = React.useRef<HTMLInputElement | null>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onPointerDown)
    window.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown, true)
    }
  }, [open])

  React.useEffect(() => {
    if (creating) {
      createInputRef.current?.focus()
    }
  }, [creating])

  const selectedLabel = React.useMemo(() => {
    const matched = options.find((o) => o.value === value)
    if (matched) return matched.label
    if (value) return value
    return ""
  }, [options, value])

  if (creating) {
    return (
      <div className="relative flex h-9 w-full items-center">
        <input
          ref={createInputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={createPlaceholder}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation()
              setCreating(false)
              if (!value.trim() && options[0]) {
                onChange(options[0].value)
              }
            }
          }}
          className="td-input h-9 w-full pr-14"
        />
        <button
          type="button"
          onClick={() => {
            setCreating(false)
            if (!value.trim() && options[0]) {
              onChange(options[0].value)
            }
          }}
          className="absolute right-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          返回
        </button>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-[10px] border bg-background px-3 text-[13px] transition-colors outline-none select-none",
          open
            ? "border-primary/55 ring-2 ring-ring/20"
            : "border-border hover:bg-accent/55"
        )}
      >
        <span
          className={cn(
            "min-w-0 truncate font-medium",
            selectedLabel ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {selectedLabel || placeholder}
        </span>
        <ChevronDownIcon
          size={14}
          className={cn(
            "shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-180 text-foreground"
          )}
        />
      </button>

      {open && (
        <div
          className={cn(
            "absolute inset-x-0 z-50 rounded-xl border border-border bg-card p-1 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.2)] animate-in-dialog",
            placement === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"
          )}
        >
          <div className="no-scrollbar flex max-h-40 flex-col gap-0.5 overflow-y-auto">
            {options.map((opt) => {
              const active = opt.value === value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                  className={cn(
                    "flex h-8 w-full shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[13px] transition-colors",
                    active
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-foreground hover:bg-accent"
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <CheckIcon size={13.5} className="shrink-0" />}
                </button>
              )
            })}
          </div>

          {creatable && (
            <div className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onChange("")
                  setCreating(true)
                }}
                className="flex h-8 w-full items-center gap-1.5 rounded-lg px-2.5 text-left text-[13px] font-medium text-primary transition-colors hover:bg-primary/10"
              >
                <PlusIcon size={13.5} />
                <span>{createLabel}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
