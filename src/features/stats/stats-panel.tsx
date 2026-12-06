import * as React from "react"
import { createPortal } from "react-dom"
import { ChartIcon } from "@/components/icons"
import { SimpleFavicon } from "@/components/simple-favicon"
import { EmptyState } from "@/components/ui/empty-state"
import {
  OpenStatusBadge,
  useIsUrlOpen,
} from "@/components/ui/open-status-badge"
import { openSmartLink } from "@/lib/open-or-focus-tab"
import { cn } from "@/lib/utils"
import {
  useHistoryStore,
  type HistoryRecord,
} from "@/stores/history-store"
import { useOpenTabsStore } from "@/stores/open-tabs-store"

type StatsRange = "today" | "7d" | "30d" | "all"
type StatsSubView = "overview" | "heatmap"
type ChartMode = "daily" | "hourly" | "weekday"
type HeatmapMode = "matrix" | "calendar90"

const RANGE_OPTIONS: ReadonlyArray<{ id: StatsRange; label: string }> = [
  { id: "today", label: "今日" },
  { id: "7d", label: "近 7 天" },
  { id: "30d", label: "近 30 天" },
  { id: "all", label: "全部" },
]

const SUB_VIEWS: ReadonlyArray<{ id: StatsSubView; label: string }> = [
  { id: "overview", label: "统计概览" },
  { id: "heatmap", label: "活跃热力" },
]

const CHART_MODES: ReadonlyArray<{ id: ChartMode; label: string }> = [
  { id: "daily", label: "每日趋势" },
  { id: "hourly", label: "24 小时" },
  { id: "weekday", label: "周内分布" },
]

const HEATMAP_MODES: ReadonlyArray<{ id: HeatmapMode; label: string }> = [
  { id: "matrix", label: "7 × 24 时段热力" },
  { id: "calendar90", label: "近 90 天活跃日历" },
]

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
const HOURS_24 = Array.from({ length: 24 }, (_, i) => i)

const PERIOD_NAMES = [
  { label: "凌晨 00:00 - 06:00", start: 0, end: 6 },
  { label: "上午 06:00 - 12:00", start: 6, end: 12 },
  { label: "下午 12:00 - 18:00", start: 12, end: 18 },
  { label: "晚间 18:00 - 22:00", start: 18, end: 22 },
  { label: "深夜 22:00 - 24:00", start: 22, end: 24 },
]

interface SiteStat {
  host: string
  label: string
  sampleUrl: string
  visits: number
}

interface PageStat {
  id: string
  title: string
  url: string
  visits: number
  lastVisitTime: number
}

interface BarDatum {
  key: string
  axisLabel: string
  hoverTitle: string
  value: number
  isHighlight: boolean
}

interface CalendarCell {
  dayIdx: number
  dateText: string
  weekdayText: string
  count: number
  outOfRange: boolean
  isToday: boolean
}

interface CalendarWeek {
  weekIdx: number
  monthLabel: string
  days: CalendarCell[]
}

interface TrendPoint {
  label: string
  value: number
}

interface HeatmapTooltipState {
  x: number
  y: number
  placeBelow: boolean
  level: HeatLevel
  countText: string
  badgeText: string
  detailText: string
}

function getPeriodShortName(hour: number): string {
  if (hour < 6) return "凌晨"
  if (hour < 12) return "上午"
  if (hour < 18) return "下午"
  if (hour < 22) return "晚间"
  return "深夜"
}

function buildSmoothSparkPath(
  pts: ReadonlyArray<{ x: number; y: number }>
): string {
  if (pts.length === 0) return ""
  if (pts.length === 1) return `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)}`
  let d = `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i]!
    const p1 = pts[i + 1]!
    const cx = ((p0.x + p1.x) * 0.5).toFixed(2)
    d += ` C ${cx} ${p0.y.toFixed(2)}, ${cx} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`
  }
  return d
}

const MiniTrendSparkline = React.memo(function MiniTrendSparkline({
  points,
  color,
  gradientId,
  meanValue,
  onHoverPoint,
}: {
  points: readonly TrendPoint[]
  color: string
  gradientId: string
  meanValue?: number
  onHoverPoint?: (pt: TrendPoint | null) => void
}) {
  const [hoverIdx, setHoverIdx] = React.useState<number | null>(null)
  const w = 124
  const h = 40
  const padX = 4
  const padTop = 5
  const padBot = 4

  const { coords, linePath, areaPath, meanY } = React.useMemo(() => {
    if (points.length === 0) {
      return { coords: [], linePath: "", areaPath: "", meanY: null }
    }
    let maxV = 1
    for (let i = 0; i < points.length; i++) {
      if (points[i]!.value > maxV) maxV = points[i]!.value
    }
    if (meanValue !== undefined && meanValue > maxV) maxV = meanValue

    const innerW = w - padX * 2
    const innerH = h - padTop - padBot
    const stepX = points.length > 1 ? innerW / (points.length - 1) : 0

    const pts = points.map((p, idx) => ({
      x: points.length > 1 ? padX + idx * stepX : w * 0.5,
      y: padTop + innerH * (1 - p.value / maxV),
    }))

    const lPath = buildSmoothSparkPath(pts)
    const first = pts[0]!
    const last = pts[pts.length - 1]!
    const aPath =
      pts.length > 1
        ? `${lPath} L ${last.x.toFixed(2)} ${(h - padBot).toFixed(2)} L ${first.x.toFixed(2)} ${(h - padBot).toFixed(2)} Z`
        : ""

    const mY =
      meanValue !== undefined && meanValue > 0
        ? padTop + innerH * (1 - meanValue / maxV)
        : null

    return { coords: pts, linePath: lPath, areaPath: aPath, meanY: mY }
  }, [points, meanValue])

  if (coords.length < 2) return null

  const activeIdx = hoverIdx !== null ? hoverIdx : coords.length - 1
  const activeCoord = coords[activeIdx]

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible select-none"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        const relX = Math.max(0, Math.min(w, e.clientX - rect.left))
        const ratio = (relX - padX) / Math.max(1, w - padX * 2)
        const idx = Math.max(
          0,
          Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))
        )
        if (idx !== hoverIdx) {
          setHoverIdx(idx)
          onHoverPoint?.(points[idx] ?? null)
        }
      }}
      onMouseLeave={() => {
        setHoverIdx(null)
        onHoverPoint?.(null)
      }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.24" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

      {meanY !== null && (
        <line
          x1={padX}
          x2={w - padX}
          y1={meanY}
          y2={meanY}
          stroke={color}
          strokeOpacity="0.38"
          strokeWidth="1"
          strokeDasharray="2.5 2.5"
        />
      )}

      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {hoverIdx !== null && activeCoord && (
        <line
          x1={activeCoord.x}
          x2={activeCoord.x}
          y1={padTop - 2}
          y2={h - padBot}
          stroke={color}
          strokeOpacity="0.32"
          strokeWidth="1"
        />
      )}

      {activeCoord && (
        <circle
          cx={activeCoord.x}
          cy={activeCoord.y}
          r={hoverIdx !== null ? 3 : 2.3}
          fill={color}
        />
      )}
    </svg>
  )
})

const ROW_HEIGHT = 36
const VIEWPORT_HEIGHT = 178
const OVERSCAN = 4

type HeatLevel = 0 | 1 | 2 | 3 | 4 | 5

const HEAT_LEVEL_CLASSES: Record<HeatLevel, string> = {
  0: "bg-[#f1f3f6] dark:bg-[#21242c]",
  1: "bg-[#d5ecde] dark:bg-[#1f3b31]",
  2: "bg-[#b7dfc2] dark:bg-[#2c5443]",
  3: "bg-[#ebd094] dark:bg-[#61502b]",
  4: "bg-[#e5a67c] dark:bg-[#78462d]",
  5: "bg-[#d67670] dark:bg-[#8a3a3b]",
}

const HEAT_LEVELS_ALL: readonly HeatLevel[] = [0, 1, 2, 3, 4, 5]

function getHeatLevel(val: number, maxVal: number): HeatLevel {
  if (val <= 0 || maxVal <= 0) return 0
  const r = val / maxVal
  if (r <= 0.18) return 1
  if (r <= 0.38) return 2
  if (r <= 0.60) return 3
  if (r <= 0.82) return 4
  return 5
}

function getWindowBounds(
  range: StatsRange,
  todayStartMs: number,
  nowMs: number
) {
  if (range === "today") {
    const elapsed = Math.max(60_000, nowMs - todayStartMs)
    const yStart = todayStartMs - 86_400_000
    return {
      startTs: todayStartMs,
      prevStartTs: yStart,
      prevEndTs: yStart + elapsed,
      prevText: "较昨日同期",
      daysSpan: 1,
    }
  }
  if (range === "7d") {
    const start = nowMs - 7 * 86_400_000
    return {
      startTs: start,
      prevStartTs: start - 7 * 86_400_000,
      prevEndTs: start,
      prevText: "较前 7 天",
      daysSpan: 7,
    }
  }
  if (range === "30d") {
    const start = nowMs - 30 * 86_400_000
    return {
      startTs: start,
      prevStartTs: start - 30 * 86_400_000,
      prevEndTs: start,
      prevText: "较前 30 天",
      daysSpan: 30,
    }
  }
  return {
    startTs: 0,
    prevStartTs: 0,
    prevEndTs: 0,
    prevText: "",
    daysSpan: 0,
  }
}

function VirtualRankList<T>({
  items,
  resetKey,
  renderRow,
}: {
  items: readonly T[]
  resetKey: string
  renderRow: (item: T, index: number) => React.ReactNode
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = React.useState(0)

  React.useEffect(() => {
    setScrollTop(0)
    if (containerRef.current) {
      containerRef.current.scrollTop = 0
    }
  }, [resetKey])

  const totalHeight =
    items.length > 0 ? items.length * ROW_HEIGHT - 2 : VIEWPORT_HEIGHT
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2
  const endIdx = Math.min(items.length, startIdx + visibleCount)

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={{ height: VIEWPORT_HEIGHT }}
      className="td-scroll relative overflow-y-auto pr-1"
    >
      <div style={{ height: totalHeight, position: "relative" }}>
        <div
          style={{
            transform: `translate3d(0, ${startIdx * ROW_HEIGHT}px, 0)`,
          }}
          className="flex flex-col gap-0.5"
        >
          {items
            .slice(startIdx, endIdx)
            .map((item, offset) => renderRow(item, startIdx + offset))}
        </div>
      </div>
    </div>
  )
}

const TopSiteRankRow = React.memo(function TopSiteRankRow({
  site,
  rank,
  totalVisits,
  maxSiteVisits,
}: {
  site: SiteStat
  rank: number
  totalVisits: number
  maxSiteVisits: number
}) {
  const isOpen = useOpenTabsStore((s) => s.openDomainSet.has(site.label))
  const pct = Math.max(1, Math.round((site.visits / totalVisits) * 100))
  const barWidth = Math.max(
    6,
    Math.round((site.visits / Math.max(1, maxSiteVisits)) * 100)
  )
  const fallbackHref = `https://${site.host}`

  return (
    <a
      href={fallbackHref}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (
          isOpen &&
          e.button === 0 &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.shiftKey &&
          !e.altKey &&
          typeof chrome !== "undefined" &&
          chrome.tabs
        ) {
          const matchedOpenTab = useOpenTabsStore
            .getState()
            .tabs.find((t) => t.domainGroup === site.label)
          if (matchedOpenTab) {
            e.preventDefault()
            void chrome.tabs
              .update(matchedOpenTab.id, { active: true })
              .then(() =>
                chrome.windows
                  ? chrome.windows.update(matchedOpenTab.windowId, {
                      focused: true,
                    })
                  : undefined
              )
          }
        }
      }}
      className="relative flex h-[34px] shrink-0 items-center gap-2.5 rounded-lg pr-2 pl-4 transition-colors hover:bg-accent/80"
    >
      {isOpen && (
        <OpenStatusBadge className="absolute top-1/2 left-[4px] -translate-y-1/2" />
      )}
      <span className="w-6 shrink-0 text-left text-xs font-medium text-muted-foreground tabular-nums">
        {rank}
      </span>
      <SimpleFavicon url={site.sampleUrl} title={site.label} size={16} />
      <span className="min-w-0 flex-1 truncate text-[13.5px] text-foreground">
        {site.label}
      </span>
      <div className="hidden h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted sm:block">
        <div
          style={{ width: `${barWidth}%` }}
          className="h-full rounded-full bg-primary/80"
        />
      </div>
      <span className="w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
        {site.visits} · {pct}%
      </span>
    </a>
  )
})

const TopPageRankRow = React.memo(function TopPageRankRow({
  entry,
  rank,
}: {
  entry: PageStat
  rank: number
}) {
  const isOpen = useIsUrlOpen(entry.url)
  return (
    <a
      href={entry.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => openSmartLink(e, entry.url, { preferExistingTab: true })}
      className="relative flex h-[34px] shrink-0 items-center gap-2.5 rounded-lg pr-2 pl-4 transition-colors hover:bg-accent/80"
    >
      {isOpen && (
        <OpenStatusBadge className="absolute top-1/2 left-[4px] -translate-y-1/2" />
      )}
      <span className="w-6 shrink-0 text-left text-xs font-medium text-muted-foreground tabular-nums">
        {rank}
      </span>
      <SimpleFavicon url={entry.url} title={entry.title} size={16} />
      <span className="min-w-0 flex-1 truncate text-[13.5px] text-foreground">
        {entry.title}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {entry.visits} 次
      </span>
    </a>
  )
})

const RhythmChartCard = React.memo(function RhythmChartCard({
  mode,
  onModeChange,
  dailyBars,
  hourlyBars,
  weekdayBars,
  defaultSummary,
  hideDaily,
}: {
  mode: ChartMode
  onModeChange: (m: ChartMode) => void
  dailyBars: readonly BarDatum[]
  hourlyBars: readonly BarDatum[]
  weekdayBars: readonly BarDatum[]
  defaultSummary: Record<ChartMode, string>
  hideDaily: boolean
}) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null)
  const effectiveMode: ChartMode =
    hideDaily && mode === "daily" ? "hourly" : mode

  React.useEffect(() => {
    setHoveredIdx(null)
  }, [effectiveMode, dailyBars])

  const bars =
    effectiveMode === "daily"
      ? dailyBars
      : effectiveMode === "weekday"
        ? weekdayBars
        : hourlyBars

  const maxVal = React.useMemo(() => {
    let m = 1
    for (let i = 0; i < bars.length; i++) {
      if (bars[i]!.value > m) m = bars[i]!.value
    }
    return m
  }, [bars])

  const hovered = hoveredIdx !== null ? bars[hoveredIdx] : undefined
  const visibleModes = hideDaily
    ? CHART_MODES.filter((m) => m.id !== "daily")
    : CHART_MODES

  return (
    <section className="td-card flex flex-col gap-3.5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-muted/80 p-0.5">
          {visibleModes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              className={cn(
                "h-full rounded-md px-2.5 text-xs font-medium transition-colors",
                effectiveMode === m.id
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-muted-foreground tabular-nums">
          {hovered
            ? `${hovered.hoverTitle} · ${hovered.value.toLocaleString()} 次`
            : defaultSummary[effectiveMode]}
        </span>
      </div>

      <div
        className={cn(
          "flex h-[120px] items-end pt-1",
          effectiveMode === "weekday"
            ? "gap-4"
            : bars.length > 35
              ? "gap-1"
              : "gap-1.5"
        )}
      >
        {bars.map((bar, idx) => {
          const hPct =
            bar.value > 0 ? Math.max(7, (bar.value / maxVal) * 100) : 3
          const active =
            hoveredIdx === idx || (hoveredIdx === null && bar.isHighlight)
          return (
            <div
              key={bar.key}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
            >
              <div className="flex w-full flex-1 items-end">
                <div
                  style={{ height: `${hPct}%` }}
                  className={cn(
                    "w-full rounded-t-[5px] transition-colors",
                    active
                      ? "bg-primary"
                      : bar.value > 0
                        ? "bg-primary/20 hover:bg-primary/45"
                        : "bg-muted"
                  )}
                />
              </div>
              <span className="h-3.5 text-[10.5px] leading-none text-muted-foreground tabular-nums select-none">
                {bar.axisLabel}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
})

/**
 * 活跃热力子页面：严格 1:1 正方形格点的 7 × 24 时段热力 + 近 90 天活跃日历
 */
const HeatmapSubViewCard = React.memo(function HeatmapSubViewCard({
  mode,
  onModeChange,
  matrix,
  rowTotals,
  maxMatrixCell,
  peakSlotLabel,
  peakSlotVal,
  weekdaySharePct,
  totalVisits,
  calendarWeeks,
  maxCalendarCell,
  activeDays90,
  totalVisits90,
  currentStreak,
  longestStreak90,
  calendarPeakText,
}: {
  mode: HeatmapMode
  onModeChange: (m: HeatmapMode) => void
  matrix: ReadonlyArray<readonly number[]>
  rowTotals: readonly number[]
  maxMatrixCell: number
  peakSlotLabel: string
  peakSlotVal: number
  weekdaySharePct: number
  totalVisits: number
  calendarWeeks: readonly CalendarWeek[]
  maxCalendarCell: number
  activeDays90: number
  totalVisits90: number
  currentStreak: number
  longestStreak90: number
  calendarPeakText: string
}) {
  const [hoveredCell, setHoveredCell] = React.useState<{
    wd: number
    hour: number
    count: number
  } | null>(null)
  const [hoveredDay, setHoveredDay] = React.useState<CalendarCell | null>(null)
  const [tooltip, setTooltip] = React.useState<HeatmapTooltipState | null>(null)

  React.useEffect(() => {
    setHoveredCell(null)
    setHoveredDay(null)
    setTooltip(null)
  }, [mode])

  const avgActive90 =
    activeDays90 > 0 ? Math.round(totalVisits90 / activeDays90) : 0

  const showCellTooltip = (
    el: HTMLElement,
    payload: Omit<HeatmapTooltipState, "x" | "y" | "placeBelow">
  ) => {
    const rect = el.getBoundingClientRect()
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280
    const x = Math.min(vw - 120, Math.max(120, rect.left + rect.width * 0.5))
    const placeBelow = rect.top < 88
    const y = placeBelow ? rect.bottom + 8 : rect.top - 8
    setTooltip({ ...payload, x, y, placeBelow })
  }

  const clearHover = () => {
    setHoveredCell(null)
    setHoveredDay(null)
    setTooltip(null)
  }

  const headerRightText = React.useMemo(() => {
    if (mode === "matrix") {
      if (hoveredCell) {
        const pct =
          totalVisits > 0
            ? ((hoveredCell.count / totalVisits) * 100).toFixed(1)
            : "0.0"
        return `${WEEKDAY_LABELS[hoveredCell.wd]} ${String(
          hoveredCell.hour
        ).padStart(2, "0")}:00 - ${String(hoveredCell.hour).padStart(
          2,
          "0"
        )}:59 · ${hoveredCell.count.toLocaleString()} 次（${pct}%）`
      }
      return peakSlotVal > 0
        ? `最密集时段：${peakSlotLabel}（${peakSlotVal.toLocaleString()} 次）`
        : "暂无活跃记录"
    }
    if (hoveredDay) {
      return `${hoveredDay.dateText} ${hoveredDay.weekdayText} · ${hoveredDay.count.toLocaleString()} 次访问`
    }
    return `近 90 天最高单日：${calendarPeakText}`
  }, [
    mode,
    hoveredCell,
    totalVisits,
    peakSlotLabel,
    peakSlotVal,
    hoveredDay,
    calendarPeakText,
  ])

  return (
    <section className="td-card flex flex-col justify-between gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted/80 p-0.5">
          {HEATMAP_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              className={cn(
                "h-full rounded-md px-3 text-xs font-medium transition-colors",
                mode === m.id
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {headerRightText}
        </span>
      </div>

      {mode === "matrix" ? (
        /* 模式 1：7 × 24 时段热力，四周留足缓冲区避免边缘格点放大裁切 */
        <div
          onScroll={clearHover}
          onMouseLeave={clearHover}
          className="no-scrollbar -mx-2 -my-1.5 overflow-x-auto px-2 py-1.5"
        >
          <div className="flex min-w-[680px] flex-col gap-1.5 p-1">
            <div className="flex items-center gap-2.5 pb-1">
              <span className="w-9 shrink-0" />
              <div className="grid flex-1 grid-cols-24 gap-1.5 text-center text-[11px] font-medium text-muted-foreground tabular-nums select-none">
                {HOURS_24.map((h) => (
                  <span
                    key={h}
                    className={cn(
                      hoveredCell?.hour === h && "font-semibold text-primary"
                    )}
                  >
                    {String(h).padStart(2, "0")}
                  </span>
                ))}
              </div>
              <span className="w-16 shrink-0 text-right text-[11px] font-medium text-muted-foreground select-none">
                合计
              </span>
            </div>

            {matrix.map((row, wd) => {
              const isRowHovered = hoveredCell?.wd === wd
              const rowSum = rowTotals[wd] ?? 0
              return (
                <div
                  key={WEEKDAY_LABELS[wd]}
                  className="flex items-center gap-2.5"
                >
                  <span
                    className={cn(
                      "w-9 shrink-0 text-xs font-medium select-none",
                      isRowHovered ? "text-primary" : "text-muted-foreground"
                    )}
                  >
                    {WEEKDAY_LABELS[wd]}
                  </span>

                  <div className="grid flex-1 grid-cols-24 gap-1.5">
                    {row.map((count, hour) => {
                      const lv = getHeatLevel(count, maxMatrixCell)
                      const isCellHovered =
                        hoveredCell?.wd === wd && hoveredCell?.hour === hour
                      return (
                        <div
                          key={hour}
                          onMouseEnter={(e) => {
                            setHoveredCell({ wd, hour, count })
                            const hh = String(hour).padStart(2, "0")
                            const period = getPeriodShortName(hour)
                            const totalPct =
                              totalVisits > 0
                                ? ((count / totalVisits) * 100).toFixed(1)
                                : "0.0"
                            const rowPct =
                              rowSum > 0
                                ? Math.round((count / rowSum) * 100)
                                : 0
                            showCellTooltip(e.currentTarget, {
                              level: lv,
                              countText: `${count.toLocaleString()} 次浏览`,
                              badgeText:
                                count === 0
                                  ? "无记录"
                                  : count === maxMatrixCell
                                    ? "峰值时段"
                                    : `占总计 ${totalPct}%`,
                              detailText:
                                count === 0
                                  ? `${WEEKDAY_LABELS[wd]} ${hh}:00 - ${hh}:59（${period}）`
                                  : `${WEEKDAY_LABELS[wd]} ${hh}:00 - ${hh}:59 · 占${WEEKDAY_LABELS[wd]} ${rowPct}%`,
                            })
                          }}
                          onMouseLeave={clearHover}
                          className={cn(
                            "aspect-square w-full rounded-[6px] transition-[transform,box-shadow,background-color]",
                            HEAT_LEVEL_CLASSES[lv],
                            isCellHovered &&
                              "z-10 scale-108 ring-2 ring-foreground/45"
                          )}
                        />
                      )
                    })}
                  </div>

                  <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums select-none">
                    {rowSum.toLocaleString()}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        /* 模式 2：近 90 天活跃日历（四周留足缓冲区防悬浮放大裁切） */
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div
            onScroll={clearHover}
            onMouseLeave={clearHover}
            className="no-scrollbar -mx-2 -my-1.5 overflow-x-auto px-2 py-1.5 lg:col-span-8"
          >
            <div className="flex min-w-[460px] flex-col gap-1.5 p-1">
              {/* 月份刻度行 */}
              <div className="flex items-center gap-2.5 pb-1">
                <span className="w-9 shrink-0" />
                <div
                  style={{
                    gridTemplateColumns: `repeat(${calendarWeeks.length}, minmax(0, 1fr))`,
                  }}
                  className="grid flex-1 gap-1.5 text-[11px] font-medium text-muted-foreground select-none"
                >
                  {calendarWeeks.map((wk) => (
                    <span key={wk.weekIdx} className="whitespace-nowrap">
                      {wk.monthLabel}
                    </span>
                  ))}
                </div>
              </div>

              {/* 按周一至周日逐行渲染，保证左侧星期文案与正方格逐行严格水平居中 */}
              {WEEKDAY_LABELS.map((wdLabel, dIdx) => {
                const isRowHovered =
                  hoveredDay !== null && hoveredDay.weekdayText === wdLabel
                return (
                  <div key={wdLabel} className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "w-9 shrink-0 text-xs font-medium select-none",
                        isRowHovered ? "text-primary" : "text-muted-foreground"
                      )}
                    >
                      {wdLabel}
                    </span>

                    <div
                      style={{
                        gridTemplateColumns: `repeat(${calendarWeeks.length}, minmax(0, 1fr))`,
                      }}
                      className="grid flex-1 gap-1.5"
                    >
                      {calendarWeeks.map((wk) => {
                        const cell = wk.days[dIdx]!
                        if (cell.outOfRange) {
                          return (
                            <div
                              key={cell.dayIdx}
                              className="aspect-square w-full rounded-[6px] opacity-0 pointer-events-none"
                            />
                          )
                        }
                        const lv = getHeatLevel(cell.count, maxCalendarCell)
                        const isHovered = hoveredDay?.dayIdx === cell.dayIdx
                        return (
                          <div
                            key={cell.dayIdx}
                            onMouseEnter={(e) => {
                              setHoveredDay(cell)
                              showCellTooltip(e.currentTarget, {
                                level: lv,
                                countText: `${cell.count.toLocaleString()} 次浏览`,
                                badgeText:
                                  cell.count === 0
                                    ? "无访问"
                                    : cell.count === maxCalendarCell
                                      ? "90 天峰值"
                                      : cell.count >= avgActive90
                                        ? "高于日均"
                                        : "日常浏览",
                                detailText: `${cell.dateText} ${cell.weekdayText}${
                                  cell.isToday ? "（今日）" : ""
                                }${
                                  cell.count > 0 && avgActive90 > 0
                                    ? ` · 活跃日均 ${avgActive90} 次`
                                    : ""
                                }`,
                              })
                            }}
                            onMouseLeave={clearHover}
                            className={cn(
                              "aspect-square w-full rounded-[6px] transition-[transform,box-shadow,background-color]",
                              HEAT_LEVEL_CLASSES[lv],
                              cell.isToday && "ring-1.5 ring-foreground/60",
                              isHovered &&
                                "z-10 scale-108 ring-2 ring-foreground/50"
                            )}
                          />
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:col-span-4">
            <div className="rounded-xl border border-border bg-background/60 px-4 py-3.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>近 90 天活跃</span>
                <span className="tabular-nums">
                  {Math.round((activeDays90 / 90) * 100)}% 天数
                </span>
              </div>
              <span className="mt-1 block text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {activeDays90} / 90 天
              </span>
            </div>

            <div className="rounded-xl border border-border bg-background/60 px-4 py-3.5">
              <span className="text-xs text-muted-foreground">当前连续活跃</span>
              <span className="mt-1 block text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {currentStreak} 天
              </span>
            </div>

            <div className="rounded-xl border border-border bg-background/60 px-4 py-3.5">
              <span className="text-xs text-muted-foreground">
                近 90 天最长连续
              </span>
              <span className="mt-1 block text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {longestStreak90} 天
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {mode === "matrix"
            ? `工作日活跃占 ${weekdaySharePct}% · 周末活跃占 ${Math.max(
                0,
                100 - weekdaySharePct
              )}%`
            : "覆盖近 90 天每日浏览活跃度"}
        </span>

        <div className="flex items-center gap-1.5 select-none">
          <span>少</span>
          {HEAT_LEVELS_ALL.map((lv) => (
            <span
              key={lv}
              className={cn("size-3 rounded-[3px]", HEAT_LEVEL_CLASSES[lv])}
            />
          ))}
          <span>多</span>
        </div>
      </div>

      {tooltip &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            style={{
              left: tooltip.x,
              top: tooltip.y,
              transform: tooltip.placeBelow
                ? "translate(-50%, 0)"
                : "translate(-50%, -100%)",
            }}
            className="pointer-events-none fixed z-50 flex min-w-[176px] flex-col gap-1 rounded-xl border border-border bg-card px-3 py-2 text-foreground shadow-[0_10px_28px_-4px_rgba(0,0,0,0.18)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.55)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-[3px] ring-1 ring-black/8 dark:ring-white/12",
                    HEAT_LEVEL_CLASSES[tooltip.level]
                  )}
                />
                <span className="text-[12.5px] font-semibold tabular-nums">
                  {tooltip.countText}
                </span>
              </div>
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground tabular-nums">
                {tooltip.badgeText}
              </span>
            </div>
            <span className="text-[11.5px] text-muted-foreground tabular-nums">
              {tooltip.detailText}
            </span>
          </div>,
          document.body
        )}
    </section>
  )
})

const STATS_PREFS_KEY = "bbb_stats_prefs_v1"

interface StatsPrefs {
  range: StatsRange
  subView: StatsSubView
  chartMode: ChartMode
  heatmapMode: HeatmapMode
}

function readStatsPrefs(): StatsPrefs {
  const fallback: StatsPrefs = {
    range: "7d",
    subView: "overview",
    chartMode: "daily",
    heatmapMode: "matrix",
  }
  try {
    const raw = localStorage.getItem(STATS_PREFS_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<StatsPrefs>
    return {
      range:
        parsed.range === "today" ||
        parsed.range === "7d" ||
        parsed.range === "30d" ||
        parsed.range === "all"
          ? parsed.range
          : fallback.range,
      subView:
        parsed.subView === "overview" || parsed.subView === "heatmap"
          ? parsed.subView
          : fallback.subView,
      chartMode:
        parsed.chartMode === "daily" ||
        parsed.chartMode === "hourly" ||
        parsed.chartMode === "weekday"
          ? parsed.chartMode
          : fallback.chartMode,
      heatmapMode:
        parsed.heatmapMode === "matrix" || parsed.heatmapMode === "calendar90"
          ? parsed.heatmapMode
          : fallback.heatmapMode,
    }
  } catch {
    return fallback
  }
}

export function StatsPanel() {
  const allEntries = useHistoryStore((s) => s.entries)
  const loading = useHistoryStore((s) => s.loading)
  const ensureVisitsHydrated = useHistoryStore((s) => s.ensureVisitsHydrated)

  const [initialPrefs] = React.useState<StatsPrefs>(readStatsPrefs)
  const [range, setRange] = React.useState<StatsRange>(initialPrefs.range)
  const [subView, setSubView] = React.useState<StatsSubView>(
    initialPrefs.subView
  )
  const [chartMode, setChartMode] = React.useState<ChartMode>(
    initialPrefs.chartMode
  )
  const [heatmapMode, setHeatmapMode] = React.useState<HeatmapMode>(
    initialPrefs.heatmapMode
  )
  const [hoverTotalPt, setHoverTotalPt] = React.useState<TrendPoint | null>(
    null
  )
  const [hoverAvgPt, setHoverAvgPt] = React.useState<TrendPoint | null>(null)

  React.useEffect(() => {
    try {
      localStorage.setItem(
        STATS_PREFS_KEY,
        JSON.stringify({ range, subView, chartMode, heatmapMode })
      )
    } catch {
      // ignore
    }
  }, [range, subView, chartMode, heatmapMode])

  React.useEffect(() => {
    setHoverTotalPt(null)
    setHoverAvgPt(null)
  }, [range])

  React.useEffect(() => {
    ensureVisitsHydrated()
  }, [ensureVisitsHydrated])

  // 近 90 天日历统计独立缓存：切换「今日 / 近 7 天 / 近 30 天 / 全部」时零重复计算
  const calendar90 = React.useMemo(() => {
    const now = new Date()
    const nowMs = now.getTime()
    const tzOffsetMs = now.getTimezoneOffset() * 60_000
    const todayDayIdx = Math.floor((nowMs - tzOffsetMs) / 86_400_000)
    const start90DayIdx = todayDayIdx - 89
    const start90StartMs = start90DayIdx * 86_400_000 + tzOffsetMs

    const dayCounts90 = new Map<number, number>()
    for (let i = 0; i < allEntries.length; i++) {
      const item = allEntries[i]!
      if (item.lastVisitTime < start90StartMs) break
      if (
        !item.url.startsWith("http://") &&
        !item.url.startsWith("https://")
      ) {
        continue
      }
      const times = item.visitTimes
      if (times && times.length > 0) {
        for (let j = 0; j < times.length; j++) {
          const vTs = times[j]!
          if (vTs < start90StartMs) break
          const dIdx = Math.floor((vTs - tzOffsetMs) / 86_400_000)
          if (dIdx >= start90DayIdx && dIdx <= todayDayIdx) {
            dayCounts90.set(dIdx, (dayCounts90.get(dIdx) ?? 0) + 1)
          }
        }
      } else if (item.lastVisitTime >= start90StartMs) {
        const dIdx = Math.floor((item.lastVisitTime - tzOffsetMs) / 86_400_000)
        if (dIdx >= start90DayIdx && dIdx <= todayDayIdx) {
          dayCounts90.set(dIdx, (dayCounts90.get(dIdx) ?? 0) + 1)
        }
      }
    }

    const todayWd = (((todayDayIdx + 3) % 7) + 7) % 7
    const currentWeekMondayIdx = todayDayIdx - todayWd
    const start90Wd = (((start90DayIdx + 3) % 7) + 7) % 7
    const firstMondayIdx = start90DayIdx - start90Wd
    const numWeeks =
      Math.round((currentWeekMondayIdx - firstMondayIdx) / 7) + 1

    const calendarWeeks: CalendarWeek[] = []
    let prevMonth = -1
    let maxCalendarCell = 0
    let activeDays90 = 0
    let totalVisits90 = 0
    let longestStreak90 = 0
    let runningStreak = 0
    let calPeakDayIdx = todayDayIdx
    let calPeakVal = 0

    for (let wk = 0; wk < numWeeks; wk++) {
      const mondayIdx = firstMondayIdx + wk * 7
      let monthLabel = ""
      for (let d = 0; d < 7; d++) {
        const dIdx = mondayIdx + d
        if (dIdx < start90DayIdx || dIdx > todayDayIdx) continue
        const dt = new Date(dIdx * 86_400_000 + tzOffsetMs)
        const m = dt.getMonth() + 1
        if (dt.getDate() === 1 || prevMonth === -1) {
          if (m !== prevMonth) {
            monthLabel = `${m}月`
            prevMonth = m
          }
          break
        }
      }

      const days: CalendarCell[] = []
      for (let d = 0; d < 7; d++) {
        const dIdx = mondayIdx + d
        const outOfRange = dIdx < start90DayIdx || dIdx > todayDayIdx
        const cnt = outOfRange ? 0 : (dayCounts90.get(dIdx) ?? 0)
        if (!outOfRange) {
          totalVisits90 += cnt
          if (cnt > 0) {
            activeDays90++
            runningStreak++
            if (runningStreak > longestStreak90) longestStreak90 = runningStreak
            if (cnt >= calPeakVal) {
              calPeakVal = cnt
              calPeakDayIdx = dIdx
            }
          } else {
            runningStreak = 0
          }
          if (cnt > maxCalendarCell) maxCalendarCell = cnt
        }
        const dt = new Date(dIdx * 86_400_000 + tzOffsetMs)
        days.push({
          dayIdx: dIdx,
          dateText: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
            2,
            "0"
          )}-${String(dt.getDate()).padStart(2, "0")}`,
          weekdayText: WEEKDAY_LABELS[d]!,
          count: cnt,
          outOfRange,
          isToday: dIdx === todayDayIdx,
        })
      }
      calendarWeeks.push({ weekIdx: wk, monthLabel, days })
    }

    let currentStreak = 0
    for (let i = 0; i < 90; i++) {
      const cnt = dayCounts90.get(todayDayIdx - i) ?? 0
      if (cnt > 0) {
        currentStreak++
      } else if (i === 0) {
        continue
      } else {
        break
      }
    }

    const calPeakDate = new Date(calPeakDayIdx * 86_400_000 + tzOffsetMs)
    const calendarPeakText =
      calPeakVal > 0
        ? `${calPeakDate.getMonth() + 1}/${calPeakDate.getDate()}（${calPeakVal.toLocaleString()} 次）`
        : "-"

    return {
      calendarWeeks,
      maxCalendarCell,
      activeDays90,
      totalVisits90,
      currentStreak,
      longestStreak90,
      calendarPeakText,
    }
  }, [allEntries])

  const data = React.useMemo(() => {
    const now = new Date()
    const nowMs = now.getTime()
    const tzOffsetMs = now.getTimezoneOffset() * 60_000
    const todayDayIdx = Math.floor((nowMs - tzOffsetMs) / 86_400_000)
    const todayStartMs = todayDayIdx * 86_400_000 + tzOffsetMs

    const { startTs, prevStartTs, prevEndTs, prevText, daysSpan } =
      getWindowBounds(range, todayStartMs, nowMs)
    const minScanTs =
      startTs > 0
        ? prevEndTs > 0
          ? Math.min(startTs, prevStartTs)
          : startTs
        : 0

    let prevVisits = 0
    let totalVisits = 0
    let earliestDayIdx = todayDayIdx

    const hourly = new Array<number>(24).fill(0)
    const weekdays = new Array<number>(7).fill(0)
    const matrix: number[][] = Array.from({ length: 7 }, () =>
      new Array<number>(24).fill(0)
    )
    const dayCountsWindow = new Map<number, number>()
    const siteMap = new Map<string, SiteStat>()
    const allPages: PageStat[] = []

    const addSiteVisits = (item: HistoryRecord, count: number) => {
      const existing = siteMap.get(item.siteLabel)
      if (existing) {
        existing.visits += count
      } else {
        siteMap.set(item.siteLabel, {
          host: item.host,
          label: item.siteLabel,
          sampleUrl: item.url,
          visits: count,
        })
      }
    }

    const recordTimestampToBuckets = (vTs: number, weight = 1) => {
      const localMs = vTs - tzOffsetMs
      const dayIdx = Math.floor(localMs / 86_400_000)
      if (dayIdx < earliestDayIdx) earliestDayIdx = dayIdx
      dayCountsWindow.set(
        dayIdx,
        (dayCountsWindow.get(dayIdx) ?? 0) + weight
      )
      const remMs = localMs - dayIdx * 86_400_000
      const hour = Math.min(23, Math.max(0, Math.floor(remMs / 3_600_000)))
      const wd = (((dayIdx + 3) % 7) + 7) % 7
      hourly[hour]! += weight
      weekdays[wd]! += weight
      matrix[wd]![hour]! += weight
    }

    for (let i = 0; i < allEntries.length; i++) {
      const item = allEntries[i]!
      const times = item.visitTimes
      const newest =
        times && times.length > 0 ? times[0]! : item.lastVisitTime

      // entries 按最近访问降序排列，一旦低于窗口与环比下界即可立即终止扫描
      if (minScanTs > 0 && newest < minScanTs) {
        break
      }

      if (
        !item.url.startsWith("http://") &&
        !item.url.startsWith("https://")
      ) {
        continue
      }

      if (prevEndTs > 0) {
        if (times && times.length > 0) {
          for (let j = 0; j < times.length; j++) {
            const vTs = times[j]!
            if (vTs < prevStartTs) break
            if (vTs < prevEndTs) prevVisits += 1
          }
        } else if (
          item.lastVisitTime >= prevStartTs &&
          item.lastVisitTime < prevEndTs
        ) {
          prevVisits += 1
        }
      }

      if (startTs > 0) {
        if (newest < startTs) continue

        let pageVisitsInWindow = 0
        if (times && times.length > 0) {
          for (let j = 0; j < times.length; j++) {
            const vTs = times[j]!
            if (vTs < startTs) break
            pageVisitsInWindow++
            recordTimestampToBuckets(vTs, 1)
          }
        } else if (item.lastVisitTime >= startTs) {
          pageVisitsInWindow = 1
          recordTimestampToBuckets(item.lastVisitTime, 1)
        }

        if (pageVisitsInWindow > 0) {
          totalVisits += pageVisitsInWindow
          addSiteVisits(item, pageVisitsInWindow)
          allPages.push({
            id: item.id,
            title: item.title,
            url: item.url,
            visits: pageVisitsInWindow,
            lastVisitTime: newest,
          })
        }
      } else {
        const recordedLen = times ? times.length : 0
        const fullCount = Math.max(item.visitCount, recordedLen)
        if (times && recordedLen > 0) {
          for (let j = 0; j < recordedLen; j++) {
            recordTimestampToBuckets(times[j]!, 1)
          }
          const extraLegacy = fullCount - recordedLen
          if (extraLegacy > 0 && item.lastVisitTime > 0) {
            recordTimestampToBuckets(item.lastVisitTime, extraLegacy)
          }
        } else if (item.lastVisitTime > 0) {
          recordTimestampToBuckets(item.lastVisitTime, fullCount)
        }

        totalVisits += fullCount
        addSiteVisits(item, fullCount)
        allPages.push({
          id: item.id,
          title: item.title,
          url: item.url,
          visits: fullCount,
          lastVisitTime: item.lastVisitTime,
        })
      }
    }

    let maxMatrixCell = 0
    let peakCellWd = 0
    let peakCellHour = 14
    let weekdaySum = 0
    for (let w = 0; w < 7; w++) {
      if (w < 5) weekdaySum += weekdays[w]!
      for (let h = 0; h < 24; h++) {
        const val = matrix[w]![h]!
        if (val > maxMatrixCell) {
          maxMatrixCell = val
          peakCellWd = w
          peakCellHour = h
        }
      }
    }
    const peakSlotLabel = `${WEEKDAY_LABELS[peakCellWd]} ${String(
      peakCellHour
    ).padStart(2, "0")}:00 - ${String(peakCellHour).padStart(2, "0")}:59`
    const weekdaySharePct =
      totalVisits > 0 ? Math.round((weekdaySum / totalVisits) * 100) : 0

    let peakDayIdx = todayDayIdx
    let peakDayVal = 0
    for (const [dIdx, cnt] of dayCountsWindow.entries()) {
      if (cnt >= peakDayVal) {
        peakDayVal = cnt
        peakDayIdx = dIdx
      }
    }
    const peakDate = new Date(peakDayIdx * 86_400_000 + tzOffsetMs)
    const peakDayLabel = `${peakDate.getMonth() + 1}/${peakDate.getDate()}`

    let peakHour = 0
    let peakHourVal = 0
    for (let h = 0; h < 24; h++) {
      if (hourly[h]! > peakHourVal) {
        peakHourVal = hourly[h]!
        peakHour = h
      }
    }

    const hourlyBars: BarDatum[] = hourly.map((val, h) => ({
      key: String(h),
      axisLabel: h % 3 === 0 ? `${String(h).padStart(2, "0")}时` : "",
      hoverTitle: `${String(h).padStart(2, "0")}:00 - ${String(h).padStart(
        2,
        "0"
      )}:59`,
      value: val,
      isHighlight: h === peakHour && val > 0,
    }))

    let peakWd = 0
    let peakWdVal = 0
    for (let w = 0; w < 7; w++) {
      if (weekdays[w]! > peakWdVal) {
        peakWdVal = weekdays[w]!
        peakWd = w
      }
    }

    const weekdayBars: BarDatum[] = weekdays.map((val, w) => ({
      key: WEEKDAY_LABELS[w]!,
      axisLabel: WEEKDAY_LABELS[w]!,
      hoverTitle: WEEKDAY_LABELS[w]!,
      value: val,
      isHighlight: w === peakWd && val > 0,
    }))

    let bestPeriod = PERIOD_NAMES[2]!
    let bestPeriodSum = -1
    for (const p of PERIOD_NAMES) {
      let s = 0
      for (let h = p.start; h < p.end; h++) s += hourly[h]!
      if (s > bestPeriodSum) {
        bestPeriodSum = s
        bestPeriod = p
      }
    }
    const bestPeriodPct =
      totalVisits > 0 ? Math.round((bestPeriodSum / totalVisits) * 100) : 0

    const effectiveDays =
      daysSpan > 0
        ? daysSpan
        : Math.max(1, todayDayIdx - earliestDayIdx + 1)
    const dailyAvg = Math.round(totalVisits / effectiveDays)

    const deltaPct =
      range !== "all" && prevVisits > 0
        ? Math.round(((totalVisits - prevVisits) / prevVisits) * 100)
        : null

    let totalTrendPoints: TrendPoint[] = []
    let avgTrendPoints: TrendPoint[] = []
    let dailyBars: BarDatum[] = []

    if (range === "today") {
      const curHour = Math.max(1, now.getHours())
      let running = 0
      for (let h = 0; h <= curHour; h++) {
        const val = hourly[h]!
        running += val
        const label = `${String(h).padStart(2, "0")}:00`
        totalTrendPoints.push({ label: `累计至 ${label}`, value: running })
        avgTrendPoints.push({ label, value: val })
      }
    } else {
      const trendSpan =
        range === "7d"
          ? 7
          : range === "30d"
            ? 30
            : Math.min(90, Math.max(7, todayDayIdx - earliestDayIdx + 1))
      const firstTrendDay = todayDayIdx - (trendSpan - 1)
      const rawDaily: Array<{ dIdx: number; label: string; value: number }> = []

      for (let i = 0; i < trendSpan; i++) {
        const dIdx = firstTrendDay + i
        const dt = new Date(dIdx * 86_400_000 + tzOffsetMs)
        const label = `${dt.getMonth() + 1}/${dt.getDate()}`
        const val = dayCountsWindow.get(dIdx) ?? 0
        rawDaily.push({ dIdx, label, value: val })
      }

      totalTrendPoints = rawDaily.map((d) => ({
        label: d.label,
        value: d.value,
      }))

      const winSize = trendSpan <= 7 ? 3 : 5
      avgTrendPoints = rawDaily.map((d, idx) => {
        const from = Math.max(0, idx - winSize + 1)
        let sum = 0
        for (let k = from; k <= idx; k++) sum += rawDaily[k]!.value
        return {
          label: `${d.label} 近${idx - from + 1}日均`,
          value: Math.round(sum / (idx - from + 1)),
        }
      })

      const labelStep =
        trendSpan <= 7 ? 1 : trendSpan <= 30 ? 5 : Math.ceil(trendSpan / 8)
      dailyBars = rawDaily.map((d, idx) => {
        const wdName = WEEKDAY_LABELS[(((d.dIdx + 3) % 7) + 7) % 7]!
        const showAxis =
          idx === 0 ||
          idx === trendSpan - 1 ||
          (idx % labelStep === 0 &&
            trendSpan - 1 - idx >= Math.ceil(labelStep * 0.6))
        return {
          key: String(d.dIdx),
          axisLabel: showAxis ? d.label : "",
          hoverTitle: `${d.label} ${wdName}`,
          value: d.value,
          isHighlight: d.dIdx === peakDayIdx && d.value > 0,
        }
      })
    }

    const allSites = Array.from(siteMap.values()).sort(
      (a, b) => b.visits - a.visits
    )

    allPages.sort((a, b) => {
      if (b.visits !== a.visits) return b.visits - a.visits
      return b.lastVisitTime - a.lastVisitTime
    })

    return {
      totalVisits,
      uniqueSites: siteMap.size,
      deltaPct,
      prevText,
      dailyAvg,
      peakDayLabel,
      peakDayVal,
      bestPeriodLabel: bestPeriod.label,
      bestPeriodPct,
      peakHourText: `${String(peakHour).padStart(2, "0")}:00`,
      totalTrendPoints,
      avgTrendPoints,
      dailyBars,
      hourlyBars,
      weekdayBars,
      defaultSummary: {
        daily:
          peakDayVal > 0
            ? `单日峰值 ${peakDayLabel}（${peakDayVal.toLocaleString()} 次）· 日均 ${dailyAvg.toLocaleString()} 次`
            : "暂无活跃记录",
        hourly: `峰值 ${String(peakHour).padStart(2, "0")}:00（${peakHourVal} 次）`,
        weekday: `${WEEKDAY_LABELS[peakWd]}最活跃（${peakWdVal} 次）`,
      } as Record<ChartMode, string>,
      allSites,
      allPages,
      matrix,
      rowTotals: weekdays,
      maxMatrixCell,
      peakSlotLabel,
      peakSlotVal: maxMatrixCell,
      weekdaySharePct,
      ...calendar90,
    }
  }, [allEntries, range, calendar90])

  if (loading) return null

  const isCalendar90Active =
    subView === "heatmap" && heatmapMode === "calendar90"

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* 顶部子工具栏：左侧时间跨度 + 摘要，右侧子页面切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {!isCalendar90Active && (
            <div className="inline-flex h-9 items-center gap-0.5 rounded-xl border border-border bg-black/[0.035] p-0.5 dark:bg-white/[0.045]">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={cn(
                    "h-full rounded-[10px] px-3 text-xs font-medium transition-colors",
                    range === opt.id
                      ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {isCalendar90Active
              ? `近 90 天累计活跃 ${data.activeDays90} 天`
              : `${data.totalVisits.toLocaleString()} 次访问 · ${data.uniqueSites} 个站点`}
          </span>
        </div>

        <div className="inline-flex h-9 items-center gap-0.5 rounded-xl border border-border bg-black/[0.035] p-0.5 dark:bg-white/[0.045]">
          {SUB_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setSubView(v.id)}
              className={cn(
                "h-full rounded-[10px] px-3.5 text-xs font-medium transition-colors",
                subView === v.id
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {!isCalendar90Active && data.totalVisits === 0 ? (
        <EmptyState
          icon={<ChartIcon size={18} />}
          title="该时间范围内暂无浏览数据"
          description="可切换至更长的时间范围查看浏览统计"
        />
      ) : subView === "overview" ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="td-card flex flex-col justify-between gap-2 p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>访问总量</span>
                <span className="truncate tabular-nums">
                  {hoverTotalPt
                    ? `${hoverTotalPt.label} · ${hoverTotalPt.value.toLocaleString()} 次`
                    : data.deltaPct !== null
                      ? `${data.prevText} ${data.deltaPct >= 0 ? "+" : ""}${data.deltaPct}%`
                      : `${data.uniqueSites} 个活跃站点`}
                </span>
              </div>
              <div className="flex items-end justify-between gap-3">
                <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  {data.totalVisits.toLocaleString()}
                </span>
                <MiniTrendSparkline
                  points={data.totalTrendPoints}
                  color="#0071e3"
                  gradientId="td-spark-total"
                  onHoverPoint={setHoverTotalPt}
                />
              </div>
            </div>

            <div className="td-card flex flex-col justify-between gap-2 p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{range === "today" ? "峰值时刻" : "日均访问"}</span>
                <span className="truncate tabular-nums">
                  {hoverAvgPt
                    ? `${hoverAvgPt.label} · ${hoverAvgPt.value.toLocaleString()} 次`
                    : range === "today"
                      ? `${data.uniqueSites} 个活跃站点`
                      : `最高 ${data.peakDayLabel} · ${data.peakDayVal.toLocaleString()}`}
                </span>
              </div>
              <div className="flex items-end justify-between gap-3">
                <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  {range === "today"
                    ? data.peakHourText
                    : `${data.dailyAvg.toLocaleString()} / 天`}
                </span>
                <MiniTrendSparkline
                  points={data.avgTrendPoints}
                  color="#10b981"
                  gradientId="td-spark-avg"
                  meanValue={range === "today" ? undefined : data.dailyAvg}
                  onHoverPoint={setHoverAvgPt}
                />
              </div>
            </div>

            <div className="td-card flex flex-col justify-between gap-2 p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>最活跃时段</span>
                <span className="tabular-nums">占 {data.bestPeriodPct}%</span>
              </div>
              <span className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
                {data.bestPeriodLabel}
              </span>
            </div>
          </div>

          <RhythmChartCard
            mode={chartMode}
            onModeChange={setChartMode}
            dailyBars={data.dailyBars}
            hourlyBars={data.hourlyBars}
            weekdayBars={data.weekdayBars}
            defaultSummary={data.defaultSummary}
            hideDaily={range === "today"}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="td-card flex flex-col gap-2 px-3.5 py-4">
              <div className="flex h-7 items-center justify-between pr-2 pl-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13.5px] font-semibold text-foreground">
                    常逛站点
                  </h2>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {data.allSites.length}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">
                  访问次数 · 占比
                </span>
              </div>

              <VirtualRankList
                items={data.allSites}
                resetKey={range}
                renderRow={(site, idx) => (
                  <TopSiteRankRow
                    key={site.label}
                    site={site}
                    rank={idx + 1}
                    totalVisits={data.totalVisits}
                    maxSiteVisits={data.allSites[0]?.visits || 1}
                  />
                )}
              />
            </section>

            <section className="td-card flex flex-col gap-2 px-3.5 py-4">
              <div className="flex h-7 items-center justify-between pr-2 pl-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13.5px] font-semibold text-foreground">
                    常看页面
                  </h2>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {data.allPages.length}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">区间访问</span>
              </div>

              <VirtualRankList
                items={data.allPages}
                resetKey={range}
                renderRow={(entry, idx) => (
                  <TopPageRankRow
                    key={`${entry.id}-${entry.url}`}
                    entry={entry}
                    rank={idx + 1}
                  />
                )}
              />
            </section>
          </div>
        </>
      ) : (
        <HeatmapSubViewCard
          mode={heatmapMode}
          onModeChange={setHeatmapMode}
          matrix={data.matrix}
          rowTotals={data.rowTotals}
          maxMatrixCell={data.maxMatrixCell}
          peakSlotLabel={data.peakSlotLabel}
          peakSlotVal={data.peakSlotVal}
          weekdaySharePct={data.weekdaySharePct}
          totalVisits={data.totalVisits}
          calendarWeeks={data.calendarWeeks}
          maxCalendarCell={data.maxCalendarCell}
          activeDays90={data.activeDays90}
          totalVisits90={data.totalVisits90}
          currentStreak={data.currentStreak}
          longestStreak90={data.longestStreak90}
          calendarPeakText={data.calendarPeakText}
        />
      )}
    </div>
  )
}
