import * as React from "react"
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
} from "@/components/icons"
import { cn } from "@/lib/utils"

export interface DateRange {
  from?: Date
  to?: Date
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"]

function stripTime(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function formatShort(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${m}/${day}`
}

function buildMonthCells(year: number, month: number): Array<{
  date: Date
  inMonth: boolean
}> {
  const firstOfMonth = new Date(year, month, 1)
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalCells = startOffset + daysInMonth <= 35 ? 35 : 42

  const cells: Array<{ date: Date; inMonth: boolean }> = []
  for (let i = 0; i < totalCells; i++) {
    const dayNum = i - startOffset + 1
    const date = new Date(year, month, dayNum)
    cells.push({ date, inMonth: date.getMonth() === month })
  }
  return cells
}

export function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRange | undefined
  onChange: (range: DateRange | undefined) => void
}) {
  const [open, setOpen] = React.useState(false)
  const [hoverDate, setHoverDate] = React.useState<Date | null>(null)
  const containerRef = React.useRef<HTMLDivElement | null>(null)

  const today = React.useMemo(() => stripTime(new Date()), [])
  const [viewMonth, setViewMonth] = React.useState<{
    year: number
    month: number
  }>(() => {
    const base = value?.from ?? new Date()
    return { year: base.getFullYear(), month: base.getMonth() }
  })

  React.useEffect(() => {
    if (!open) {
      setHoverDate(null)
      return
    }
    if (value?.from) {
      setViewMonth({
        year: value.from.getFullYear(),
        month: value.from.getMonth(),
      })
    }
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
  }, [open, value?.from])

  const hasValue = Boolean(value?.from)
  const label = React.useMemo(() => {
    if (!value?.from) return "日期筛选"
    if (!value.to || sameDay(value.from, value.to)) {
      return formatShort(value.from)
    }
    return `${formatShort(value.from)} - ${formatShort(value.to)}`
  }, [value])

  const selectPreset = (days: number) => {
    const now = stripTime(new Date())
    const from =
      days === 0
        ? now
        : new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
    onChange({ from, to: now })
    setOpen(false)
  }

  const cells = React.useMemo(
    () => buildMonthCells(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  )

  const canGoNext =
    viewMonth.year < today.getFullYear() ||
    (viewMonth.year === today.getFullYear() &&
      viewMonth.month < today.getMonth())

  const stepMonth = (delta: number) => {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  const handleDayClick = (d: Date) => {
    if (d.getTime() > today.getTime()) return
    if (!value?.from || (value.from && value.to)) {
      onChange({ from: d, to: undefined })
      return
    }
    if (d.getTime() < value.from.getTime()) {
      onChange({ from: d, to: value.from })
    } else {
      onChange({ from: value.from, to: d })
    }
  }

  const previewRange = React.useMemo(() => {
    if (!value?.from) return null
    const end = value.to ?? hoverDate
    if (!end) return { start: value.from.getTime(), end: value.from.getTime() }
    const a = value.from.getTime()
    const b = end.getTime()
    return a <= b ? { start: a, end: b } : { start: b, end: a }
  }, [value?.from, value?.to, hoverDate])

  return (
    <div ref={containerRef} className="relative">
      <div
        className={cn(
          "inline-flex h-9 items-center rounded-xl border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.025)] transition-colors",
          hasValue || open ? "border-primary/45" : "border-border"
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "inline-flex h-full items-center gap-1.5 px-3 text-[13px] font-medium outline-none",
            hasValue
              ? "text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <CalendarIcon
            size={14}
            className={hasValue ? "text-primary" : undefined}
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
            className="mr-1.5 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute top-11 left-0 z-40 w-[268px] rounded-2xl border border-border bg-card p-3.5 shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16)] animate-in-dialog">
          <div className="mb-2.5 flex items-center justify-between gap-1 border-b border-border pb-2.5">
            <div className="flex items-center gap-1">
              {[
                { label: "今天", days: 0 },
                { label: "近 7 天", days: 7 },
                { label: "近 30 天", days: 30 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => selectPreset(preset.days)}
                  className="rounded-lg bg-muted/80 px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {hasValue && (
              <button
                type="button"
                onClick={() => {
                  onChange(undefined)
                  setOpen(false)
                }}
                className="rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                清除
              </button>
            )}
          </div>

          <div className="mb-2 flex items-center justify-between px-0.5">
            <button
              type="button"
              aria-label="上一月"
              onClick={() => stepMonth(-1)}
              className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronLeftIcon size={15} />
            </button>
            <span className="text-[13px] font-semibold text-foreground tabular-nums">
              {viewMonth.year} 年 {viewMonth.month + 1} 月
            </span>
            <button
              type="button"
              aria-label="下一月"
              disabled={!canGoNext}
              onClick={() => stepMonth(1)}
              className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
            >
              <ChevronRightIcon size={15} />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center">
            {WEEKDAYS.map((w) => (
              <span
                key={w}
                className="py-1 text-[11px] font-medium text-muted-foreground select-none"
              >
                {w}
              </span>
            ))}
          </div>

          <div
            className="grid grid-cols-7 gap-y-0.5"
            onMouseLeave={() => setHoverDate(null)}
          >
            {cells.map(({ date, inMonth }) => {
              const ts = date.getTime()
              const isFuture = ts > today.getTime()
              const isToday = ts === today.getTime()
              const isStart =
                previewRange !== null && ts === previewRange.start
              const isEnd = previewRange !== null && ts === previewRange.end
              const isMiddle =
                previewRange !== null &&
                ts > previewRange.start &&
                ts < previewRange.end

              return (
                <button
                  key={ts}
                  type="button"
                  disabled={isFuture}
                  onClick={() => handleDayClick(date)}
                  onMouseEnter={() => {
                    if (!isFuture && value?.from && !value.to) {
                      setHoverDate(date)
                    }
                  }}
                  className={cn(
                    "relative inline-flex h-8 w-full items-center justify-center text-xs font-medium tabular-nums transition-colors select-none",
                    isStart && isEnd && "rounded-lg bg-primary text-primary-foreground",
                    isStart && !isEnd && "rounded-l-lg bg-primary text-primary-foreground",
                    isEnd && !isStart && "rounded-r-lg bg-primary text-primary-foreground",
                    isMiddle && "bg-primary/14 text-foreground",
                    !isStart &&
                      !isEnd &&
                      !isMiddle && [
                        "rounded-lg",
                        isToday
                          ? "font-semibold text-primary"
                          : inMonth
                            ? "text-foreground"
                            : "text-muted-foreground/45",
                        !isFuture && "hover:bg-accent",
                      ],
                    isFuture && "cursor-not-allowed opacity-25"
                  )}
                >
                  {date.getDate()}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
