import * as React from "react"
import { SimpleFavicon } from "@/components/simple-favicon"
import { cn } from "@/lib/utils"

type StatsRange = "today" | "7d" | "30d" | "all"

const RANGE_OPTIONS: Array<{ id: StatsRange; label: string }> = [
  { id: "today", label: "近 1 天" },
  { id: "7d", label: "近 7 天" },
  { id: "30d", label: "近 30 天" },
  { id: "all", label: "全部" },
]

interface RawHistoryItem {
  url: string
  visitCount: number
  lastVisitTime: number
}

interface SiteStat {
  host: string
  label: string
  sampleUrl: string
  visits: number
  uniquePages: number
}

interface CategoryStat {
  id: string
  label: string
  color: string
  visits: number
}

const CATEGORIES: Array<{ id: string; label: string; color: string }> = [
  { id: "dev", label: "科研开发", color: "#007aff" },
  { id: "ai", label: "AI 工具", color: "#8b5cf6" },
  { id: "doc", label: "文档协作", color: "#10b981" },
  { id: "media", label: "影音娱乐", color: "#f59e0b" },
  { id: "other", label: "搜索与其他", color: "#94a3b8" },
]

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]

const DAY_PERIODS = [
  { id: "dawn", label: "凌晨 00-06", start: 0, end: 6, color: "#6366f1" },
  { id: "morning", label: "上午 06-12", start: 6, end: 12, color: "#0ea5e9" },
  { id: "afternoon", label: "下午 12-18", start: 12, end: 18, color: "#007aff" },
  { id: "evening", label: "晚间 18-22", start: 18, end: 22, color: "#f59e0b" },
  { id: "night", label: "夜间 22-24", start: 22, end: 24, color: "#8b5cf6" },
]

function getSiteLabel(host: string): string {
  if (host.endsWith("feishu.cn") || host.endsWith("larksuite.com")) return "飞书"
  if (host === "github.com" || host.endsWith(".github.com")) return "GitHub"
  if (host === "mail.google.com") return "Gmail"
  if (host === "gemini.google.com") return "Gemini"
  if (host === "google.com" || host.endsWith(".google.com")) return "Google"
  if (host.endsWith("youtube.com") || host === "youtu.be") return "YouTube"
  if (host.endsWith("bilibili.com")) return "哔哩哔哩"
  if (host.endsWith("xiaohongshu.com")) return "小红书"
  if (host.endsWith("overleaf.com")) return "Overleaf"
  if (host.endsWith("kaggle.com")) return "Kaggle"
  if (host === "arxiv.org" || host.endsWith(".arxiv.org")) return "arXiv"
  if (host === "chatgpt.com" || host.endsWith("openai.com")) return "ChatGPT"
  if (host.endsWith("claude.ai")) return "Claude"
  if (host.endsWith("zhihu.com")) return "知乎"
  if (host.endsWith("notion.so") || host.endsWith("notion.site")) return "Notion"
  return host
}

function classifyHost(host: string): string {
  if (
    host === "chatgpt.com" ||
    host.endsWith("openai.com") ||
    host.endsWith("claude.ai") ||
    host === "gemini.google.com" ||
    host.endsWith("perplexity.ai") ||
    host.endsWith("deepseek.com") ||
    host.endsWith("poe.com")
  ) {
    return "ai"
  }
  if (
    host === "github.com" ||
    host.endsWith(".github.com") ||
    host.endsWith("overleaf.com") ||
    host === "arxiv.org" ||
    host.endsWith(".arxiv.org") ||
    host.endsWith("kaggle.com") ||
    host.endsWith("openreview.net") ||
    host.endsWith("huggingface.co") ||
    host.endsWith("stackoverflow.com") ||
    host.endsWith("scholar.google.com") ||
    host.endsWith("ieee.org") ||
    host.endsWith("acm.org") ||
    host.endsWith("localhost") ||
    host === "127.0.0.1"
  ) {
    return "dev"
  }
  if (
    host.endsWith("feishu.cn") ||
    host.endsWith("larksuite.com") ||
    host.endsWith("notion.so") ||
    host.endsWith("notion.site") ||
    host === "mail.google.com" ||
    host.endsWith("exmail.qq.com") ||
    host.endsWith("docs.google.com")
  ) {
    return "doc"
  }
  if (
    host.endsWith("youtube.com") ||
    host === "youtu.be" ||
    host.endsWith("bilibili.com") ||
    host.endsWith("xiaohongshu.com") ||
    host.endsWith("zhihu.com") ||
    host.endsWith("weibo.com") ||
    host.endsWith("twitter.com") ||
    host.endsWith("x.com") ||
    host.endsWith("reddit.com") ||
    host.endsWith("douyin.com")
  ) {
    return "media"
  }
  return "other"
}

function getRangeStart(range: StatsRange): number {
  if (range === "all") return 0
  const now = new Date()
  if (range === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  }
  const days = range === "7d" ? 7 : 30
  return Date.now() - days * 24 * 60 * 60 * 1000
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`
}

export function StatsPanel() {
  const [range, setRange] = React.useState<StatsRange>("7d")
  const [rawItems, setRawItems] = React.useState<RawHistoryItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [hoveredHour, setHoveredHour] = React.useState<number | null>(null)
  const [hoveredDay, setHoveredDay] = React.useState<number | null>(null)

  React.useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.history) {
      setLoading(false)
      return
    }
    let alive = true
    void (async () => {
      try {
        const res = await chrome.history.search({
          text: "",
          startTime: 0,
          maxResults: 100000,
        })
        if (!alive) return
        const cleaned: RawHistoryItem[] = []
        for (const h of res) {
          if (!h.url) continue
          if (
            !h.url.startsWith("http://") &&
            !h.url.startsWith("https://")
          ) {
            continue
          }
          cleaned.push({
            url: h.url,
            visitCount: Math.max(1, h.visitCount ?? 1),
            lastVisitTime: h.lastVisitTime ?? 0,
          })
        }
        setRawItems(cleaned)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  // 近 1 / 7 / 30 天跨周期对比 + 近 14 天每日趋势（不随顶部 range 变）
  const multiWindow = React.useMemo(() => {
    const now = new Date()
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime()
    const d7Start = Date.now() - 7 * 86400_000
    const d30Start = Date.now() - 30 * 86400_000

    let count1d = 0
    let count7d = 0
    let count30d = 0

    // 近 14 天每日桶
    const dailyBuckets: Array<{ key: string; label: string; count: number }> = []
    const dailyMap = new Map<string, number>()
    for (let i = 13; i >= 0; i--) {
      const d = new Date(todayStart - i * 86400_000)
      const k = dateKey(d)
      dailyMap.set(k, 0)
      dailyBuckets.push({
        key: k,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        count: 0,
      })
    }

    for (const item of rawItems) {
      const ts = item.lastVisitTime
      if (ts >= todayStart) count1d++
      if (ts >= d7Start) count7d++
      if (ts >= d30Start) count30d++
      if (ts >= todayStart - 13 * 86400_000) {
        const k = dateKey(new Date(ts))
        if (dailyMap.has(k)) {
          dailyMap.set(k, (dailyMap.get(k) ?? 0) + 1)
        }
      }
    }

    for (const b of dailyBuckets) {
      b.count = dailyMap.get(b.key) ?? 0
    }
    const maxDaily = Math.max(1, ...dailyBuckets.map((b) => b.count))

    return {
      count1d,
      count7d,
      avg7d: Math.round(count7d / 7),
      count30d,
      avg30d: Math.round(count30d / 30),
      dailyBuckets,
      maxDaily,
    }
  }, [rawItems])

  // 当前所选时间段的深度统计
  const stats = React.useMemo(() => {
    const startTs = getRangeStart(range)
    const filtered =
      startTs > 0
        ? rawItems.filter((item) => item.lastVisitTime >= startTs)
        : rawItems

    let totalVisits = 0
    let totalRawVisitCount = 0
    const siteMap = new Map<string, SiteStat>()
    const catMap = new Map<string, number>()
    const hourly = new Array<number>(24).fill(0)
    const weekdays = new Array<number>(7).fill(0) // 0=周一 .. 6=周日
    let weekdaySum = 0
    let weekendSum = 0

    for (const item of filtered) {
      let host = ""
      try {
        host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, "")
      } catch {
        continue
      }
      if (!host) continue

      const weight = range === "all" ? item.visitCount : 1
      totalVisits += weight
      totalRawVisitCount += item.visitCount

      const label = getSiteLabel(host)
      const existing = siteMap.get(label)
      if (existing) {
        existing.visits += weight
        existing.uniquePages += 1
      } else {
        siteMap.set(label, {
          host,
          label,
          sampleUrl: item.url,
          visits: weight,
          uniquePages: 1,
        })
      }

      const catId = classifyHost(host)
      catMap.set(catId, (catMap.get(catId) ?? 0) + weight)

      if (item.lastVisitTime > 0) {
        const d = new Date(item.lastVisitTime)
        const hour = d.getHours()
        hourly[hour] = (hourly[hour] ?? 0) + weight
        const wd = (d.getDay() + 6) % 7 // 周一=0 .. 周日=6
        weekdays[wd] = (weekdays[wd] ?? 0) + weight
        if (wd < 5) weekdaySum += weight
        else weekendSum += weight
      }
    }

    const topSites = Array.from(siteMap.values())
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10)

    const categories: CategoryStat[] = CATEGORIES.map((c) => ({
      ...c,
      visits: catMap.get(c.id) ?? 0,
    }))
      .filter((c) => c.visits > 0)
      .sort((a, b) => b.visits - a.visits)

    let peakHour = 0
    let peakCount = 0
    for (let h = 0; h < 24; h++) {
      if (hourly[h]! > peakCount) {
        peakCount = hourly[h]!
        peakHour = h
      }
    }

    const maxWeekday = Math.max(1, ...weekdays)

    // 5 大自然时段汇总
    const periods = DAY_PERIODS.map((p) => {
      let sum = 0
      for (let h = p.start; h < p.end; h++) sum += hourly[h] ?? 0
      return { ...p, visits: sum }
    })

    // 自动提炼个人浏览 Pattern 洞察
    const lateNight = (periods[0]?.visits ?? 0) + (periods[4]?.visits ?? 0)
    const lateNightPct =
      totalVisits > 0 ? Math.round((lateNight / totalVisits) * 100) : 0
    const morningVisits = periods[1]?.visits ?? 0
    const afternoonVisits = periods[2]?.visits ?? 0
    const eveningVisits = periods[3]?.visits ?? 0

    let chronoType = "全天均衡型"
    if (lateNightPct >= 25) chronoType = "夜猫子型"
    else if (eveningVisits >= morningVisits && eveningVisits >= afternoonVisits)
      chronoType = "晚间高效型"
    else if (morningVisits > afternoonVisits) chronoType = "早起晨间型"
    else chronoType = "午后主力型"

    const productiveVisits =
      (catMap.get("dev") ?? 0) +
      (catMap.get("ai") ?? 0) +
      (catMap.get("doc") ?? 0)
    const mediaVisits = catMap.get("media") ?? 0
    const focusPct =
      totalVisits > 0 ? Math.round((productiveVisits / totalVisits) * 100) : 0
    const mediaPct =
      totalVisits > 0 ? Math.round((mediaVisits / totalVisits) * 100) : 0

    const weekdayAvg = Math.round(weekdaySum / 5)
    const weekendAvg = Math.round(weekendSum / 2)
    const avgRevisit =
      filtered.length > 0
        ? (totalRawVisitCount / filtered.length).toFixed(1)
        : "1.0"

    return {
      totalVisits,
      uniquePages: filtered.length,
      uniqueSites: siteMap.size,
      topSites,
      categories,
      hourly,
      peakHour,
      peakCount,
      weekdays,
      maxWeekday,
      periods,
      patterns: {
        chronoType,
        lateNightPct,
        focusPct,
        mediaPct,
        weekdayAvg,
        weekendAvg,
        avgRevisit,
      },
    }
  }, [rawItems, range])

  if (loading) return null

  const topSite = stats.topSites[0]
  const topSitePct =
    topSite && stats.totalVisits > 0
      ? Math.round((topSite.visits / stats.totalVisits) * 100)
      : 0

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {/* 1. 近 1 / 7 / 30 天横向对比 + 范围切换 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 1 天（今日）</span>
            <span className="tabular-nums">
              对比 7 日均{" "}
              {multiWindow.avg7d > 0
                ? `${multiWindow.count1d >= multiWindow.avg7d ? "+" : ""}${Math.round(
                    ((multiWindow.count1d - multiWindow.avg7d) /
                      multiWindow.avg7d) *
                      100
                  )}%`
                : "-"}
            </span>
          </div>
          <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {multiWindow.count1d.toLocaleString()}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 7 天</span>
            <span className="tabular-nums">日均 {multiWindow.avg7d} 页</span>
          </div>
          <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {multiWindow.count7d.toLocaleString()}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近 30 天</span>
            <span className="tabular-nums">日均 {multiWindow.avg30d} 页</span>
          </div>
          <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {multiWindow.count30d.toLocaleString()}
          </span>
        </div>
      </div>

      {/* 近 14 天每日趋势 */}
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            近 14 天浏览趋势
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {hoveredDay !== null
              ? `${multiWindow.dailyBuckets[hoveredDay]?.label} · ${multiWindow.dailyBuckets[hoveredDay]?.count} 页`
              : `日均 ${multiWindow.avg7d} 页（近 7 天）`}
          </span>
        </div>
        <div className="flex h-28 items-end gap-2 pt-2">
          {multiWindow.dailyBuckets.map((day, idx) => {
            const hPct = Math.max(
              day.count > 0 ? 8 : 3,
              (day.count / multiWindow.maxDaily) * 100
            )
            const isToday = idx === multiWindow.dailyBuckets.length - 1
            const isHovered = hoveredDay === idx
            return (
              <div
                key={day.key}
                onMouseEnter={() => setHoveredDay(idx)}
                onMouseLeave={() => setHoveredDay(null)}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                <div className="flex w-full flex-1 items-end">
                  <div
                    style={{ height: `${hPct}%` }}
                    className={cn(
                      "w-full rounded-t-md transition-all",
                      isToday || isHovered
                        ? "bg-primary"
                        : day.count > 0
                          ? "bg-primary/25 hover:bg-primary/50"
                          : "bg-muted"
                    )}
                  />
                </div>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {idx % 2 === 1 || isToday ? day.label : ""}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      {/* 深度分析时间范围切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="inline-flex items-center gap-0.5 rounded-xl bg-black/[0.045] p-0.5 dark:bg-white/[0.06]">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
                range === opt.id
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          {stats.uniqueSites} 个独立站点 · 最常访问 {topSite?.label ?? "-"}（{topSitePct}%）
        </span>
      </div>

      {stats.totalVisits === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center text-sm text-muted-foreground">
          该时间范围内暂无浏览数据
        </div>
      ) : (
        <>
          {/* 2. 浏览特点与行为 Pattern 画像 */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <span className="text-xs text-muted-foreground">作息特点</span>
              <span className="text-lg font-semibold text-foreground">
                {stats.patterns.chronoType}
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                深夜/夜间占比 {stats.patterns.lateNightPct}% · 峰值{" "}
                {String(stats.peakHour).padStart(2, "0")}:00
              </span>
            </div>

            <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <span className="text-xs text-muted-foreground">效率专注度</span>
              <span className="text-lg font-semibold text-foreground tabular-nums">
                {stats.patterns.focusPct}%
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                科研/AI/文档 vs 娱乐 {stats.patterns.mediaPct}%
              </span>
            </div>

            <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <span className="text-xs text-muted-foreground">工作日 vs 周末</span>
              <span className="text-lg font-semibold text-foreground tabular-nums">
                {stats.patterns.weekdayAvg} / {stats.patterns.weekendAvg}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {stats.patterns.weekdayAvg >= stats.patterns.weekendAvg
                  ? "工作日上网强度更高"
                  : "周末浏览更活跃"}
              </span>
            </div>

            <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <span className="text-xs text-muted-foreground">单页平均回访</span>
              <span className="text-lg font-semibold text-foreground tabular-nums">
                {stats.patterns.avgRevisit} 次
              </span>
              <span className="text-[11px] text-muted-foreground">
                {Number(stats.patterns.avgRevisit) >= 2.2
                  ? "偏高频复用固定工具页"
                  : "偏广泛探索新页面"}
              </span>
            </div>
          </div>

          {/* 3. 24 小时分布 + 时段/周内分布 */}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
            <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  24 小时活跃分布
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {hoveredHour !== null
                    ? `${String(hoveredHour).padStart(2, "0")}:00 - ${String(
                        hoveredHour
                      ).padStart(2, "0")}:59 · ${stats.hourly[hoveredHour]} 次`
                    : `峰值 ${String(stats.peakHour).padStart(2, "0")}:00（${stats.peakCount} 次）`}
                </span>
              </div>

              <div className="flex h-32 items-end gap-1 pt-2">
                {stats.hourly.map((count, hour) => {
                  const heightPct =
                    stats.peakCount > 0
                      ? Math.max(
                          count > 0 ? 6 : 2,
                          (count / stats.peakCount) * 100
                        )
                      : 2
                  const isPeak = hour === stats.peakHour && count > 0
                  const isHovered = hoveredHour === hour
                  return (
                    <div
                      key={hour}
                      onMouseEnter={() => setHoveredHour(hour)}
                      onMouseLeave={() => setHoveredHour(null)}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <div className="flex w-full flex-1 items-end">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={cn(
                            "w-full rounded-t-sm transition-all",
                            isPeak || isHovered
                              ? "bg-primary"
                              : count > 0
                                ? "bg-primary/25 hover:bg-primary/50"
                                : "bg-muted"
                          )}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {hour % 3 === 0 ? hour : ""}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <h2 className="text-sm font-semibold text-foreground">
                时间段分布
              </h2>
              <div className="flex flex-col gap-2.5 pt-1">
                {stats.periods.map((p) => {
                  const pct =
                    stats.totalVisits > 0
                      ? Math.round((p.visits / stats.totalVisits) * 100)
                      : 0
                  return (
                    <div key={p.id} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-foreground">{p.label}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          style={{
                            width: `${Math.max(p.visits > 0 ? 3 : 0, pct)}%`,
                            backgroundColor: p.color,
                          }}
                          className="h-full rounded-full"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          </div>

          {/* 4. Top 10 站点 + 类别分布与周内分布 */}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  常逛站点 Top 10
                </h2>
                <span className="text-xs text-muted-foreground">
                  访问 / 占比
                </span>
              </div>
              <div className="flex flex-col gap-2.5">
                {stats.topSites.map((site) => {
                  const pct = Math.max(
                    1,
                    Math.round((site.visits / stats.totalVisits) * 100)
                  )
                  const barWidth = Math.max(
                    4,
                    Math.round(
                      (site.visits / (stats.topSites[0]?.visits || 1)) * 100
                    )
                  )
                  return (
                    <div key={site.label} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <SimpleFavicon
                            url={site.sampleUrl}
                            title={site.label}
                            size={15}
                          />
                          <span className="truncate font-medium text-foreground">
                            {site.label}
                          </span>
                        </div>
                        <span className="shrink-0 text-muted-foreground tabular-nums">
                          {site.visits} 次 · {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          style={{ width: `${barWidth}%` }}
                          className="h-full rounded-full bg-primary/75"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <div className="flex flex-col gap-4">
              <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                <h2 className="text-sm font-semibold text-foreground">
                  浏览类别分布
                </h2>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                  {stats.categories.map((cat) => {
                    const widthPct = (cat.visits / stats.totalVisits) * 100
                    return (
                      <div
                        key={cat.id}
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: cat.color,
                        }}
                        title={`${cat.label}: ${Math.round(widthPct)}%`}
                      />
                    )
                  })}
                </div>
                <div className="flex flex-col gap-2.5">
                  {stats.categories.map((cat) => {
                    const pct = Math.max(
                      1,
                      Math.round((cat.visits / stats.totalVisits) * 100)
                    )
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            style={{ backgroundColor: cat.color }}
                            className="size-2.5 shrink-0 rounded-full"
                          />
                          <span className="font-medium text-foreground">
                            {cat.label}
                          </span>
                        </div>
                        <span className="text-muted-foreground tabular-nums">
                          {cat.visits} 次 · {pct}%
                        </span>
                      </div>
                    )
                  })}
                </div>
              </section>

              <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                <h2 className="text-sm font-semibold text-foreground">
                  周内活跃分布
                </h2>
                <div className="flex h-24 items-end gap-2 pt-1">
                  {stats.weekdays.map((count, idx) => {
                    const hPct = Math.max(
                      count > 0 ? 8 : 3,
                      (count / stats.maxWeekday) * 100
                    )
                    const isWeekend = idx >= 5
                    return (
                      <div
                        key={WEEKDAY_LABELS[idx]}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                      >
                        <div className="flex w-full flex-1 items-end">
                          <div
                            style={{ height: `${hPct}%` }}
                            title={`${WEEKDAY_LABELS[idx]}: ${count} 次`}
                            className={cn(
                              "w-full rounded-t-md transition-all",
                              isWeekend ? "bg-amber-500/55" : "bg-primary/65"
                            )}
                          />
                        </div>
                        <span className="text-[10px] text-muted-foreground">
                          {WEEKDAY_LABELS[idx]}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
