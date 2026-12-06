import * as React from "react"
import { DayPicker, type DateRange } from "react-day-picker"
import { zhCN } from "date-fns/locale"
import { format, subDays } from "date-fns"
import "react-day-picker/style.css"
import { HugeiconsIcon } from "@hugeicons/react"
import { Calendar03Icon, Cancel01Icon } from "@hugeicons/core-free-icons"
import { cn } from "@/lib/utils"

export type { DateRange }

export function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRange | undefined
  onChange: (range: DateRange | undefined) => void
}) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement | null>(null)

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
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const hasValue = Boolean(value?.from)
  const label = React.useMemo(() => {
    if (!value?.from) return "日期筛选"
    if (!value.to) return format(value.from, "MM/dd")
    if (format(value.from, "yyyy-MM-dd") === format(value.to, "yyyy-MM-dd")) {
      return format(value.from, "MM/dd")
    }
    return `${format(value.from, "MM/dd")} - ${format(value.to, "MM/dd")}`
  }, [value])

  const selectPreset = (days: number) => {
    const today = new Date()
    onChange({
      from: days === 0 ? today : subDays(today, days - 1),
      to: today,
    })
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        className={cn(
          "inline-flex h-9 items-center rounded-xl border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors",
          hasValue || open ? "border-primary/40" : "border-border"
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "inline-flex h-full items-center gap-1.5 px-3 text-xs font-medium outline-none",
            hasValue ? "text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <HugeiconsIcon
            icon={Calendar03Icon}
            size={14}
            className={hasValue ? "text-primary" : undefined}
            aria-hidden="true"
          />
          <span className="tabular-nums">{label}</span>
        </button>
        {hasValue && (
          <button
            type="button"
            title="清除日期筛选"
            aria-label="清除日期筛选"
            onClick={(e) => {
              e.stopPropagation()
              onChange(undefined)
            }}
            className="mr-1.5 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={12} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute top-11 left-0 z-40 rounded-2xl border border-border bg-card p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.12)]">
          <div className="mb-2.5 flex items-center justify-between gap-1.5 border-b border-border pb-2.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => selectPreset(0)}
                className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              >
                今天
              </button>
              <button
                type="button"
                onClick={() => selectPreset(7)}
                className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              >
                近 7 天
              </button>
              <button
                type="button"
                onClick={() => selectPreset(30)}
                className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              >
                近 30 天
              </button>
            </div>
            {hasValue && (
              <button
                type="button"
                onClick={() => {
                  onChange(undefined)
                  setOpen(false)
                }}
                className="rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                清除
              </button>
            )}
          </div>

          <div className="tabdeck-daypicker">
            <DayPicker
              mode="range"
              locale={zhCN}
              selected={value}
              onSelect={onChange}
              disabled={{ after: new Date() }}
              showOutsideDays
            />
          </div>
        </div>
      )}
    </div>
  )
}
