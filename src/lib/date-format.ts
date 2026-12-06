let cachedDayKey = -1
let cachedTodayStartMs = 0
let cachedYesterdayStartMs = 0
let cachedTzOffsetMs = 0

function syncDayBounds(nowMs: number): void {
  if (nowMs - cachedTodayStartMs >= 0 && nowMs - cachedTodayStartMs < 86_400_000) {
    return
  }
  const now = new Date(nowMs)
  cachedTzOffsetMs = now.getTimezoneOffset() * 60_000
  const dayIdx = Math.floor((nowMs - cachedTzOffsetMs) / 86_400_000)
  if (dayIdx !== cachedDayKey) {
    cachedDayKey = dayIdx
    cachedTodayStartMs = dayIdx * 86_400_000 + cachedTzOffsetMs
    cachedYesterdayStartMs = cachedTodayStartMs - 86_400_000
  }
}

function formatHmFast(ts: number): string {
  const localMs = ts - cachedTzOffsetMs
  const dayMs = ((localMs % 86_400_000) + 86_400_000) % 86_400_000
  const hh = Math.floor(dayMs / 3_600_000)
  const mm = Math.floor((dayMs % 3_600_000) / 60_000)
  return `${hh < 10 ? "0" : ""}${hh}:${mm < 10 ? "0" : ""}${mm}`
}

/**
 * 零冗余 Date 分配的历史访问时间格式化（今日/昨日纯整数运算）
 */
export function formatHistoryTimeFast(ts?: number): string {
  if (!ts) return ""
  const nowMs = Date.now()
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 60) return "刚刚"
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`

  syncDayBounds(nowMs)
  if (ts >= cachedTodayStartMs) {
    return formatHmFast(ts)
  }
  if (ts >= cachedYesterdayStartMs) {
    return `昨天 ${formatHmFast(ts)}`
  }
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()} ${formatHmFast(ts)}`
}

/**
 * 零冗余 Date 分配的标签页最近活跃时间格式化
 */
export function formatTabTimeFast(ts?: number): string {
  if (!ts) return ""
  const nowMs = Date.now()
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 60) return "刚刚"
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`

  syncDayBounds(nowMs)
  if (ts >= cachedTodayStartMs) {
    return formatHmFast(ts)
  }
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
