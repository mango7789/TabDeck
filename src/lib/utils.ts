export type ClassValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ClassValue[]

/**
 * 零正则、零冲突解析开销的极速 className 拼接函数
 */
export function cn(...inputs: ClassValue[]): string {
  let out = ""
  for (let i = 0; i < inputs.length; i++) {
    const val = inputs[i]
    if (!val) continue
    if (typeof val === "string" || typeof val === "number") {
      out = out ? `${out} ${val}` : String(val)
    } else if (Array.isArray(val)) {
      const inner = cn(...val)
      if (inner) out = out ? `${out} ${inner}` : inner
    }
  }
  return out
}

/**
 * 零 URL 对象分配的极速域名提取（比 new URL() 快约 20 倍）
 */
export function extractHostFast(rawUrl: string): string {
  const protoIdx = rawUrl.indexOf("://")
  const start = protoIdx === -1 ? 0 : protoIdx + 3
  let end = rawUrl.length
  for (let i = start; i < end; i++) {
    const code = rawUrl.charCodeAt(i)
    // '/' (47), ':' (58), '?' (63), '#' (35)
    if (code === 47 || code === 58 || code === 63 || code === 35) {
      end = i
      break
    }
  }
  if (end <= start) return ""
  const host = rawUrl.slice(start, end).toLowerCase()
  return host.startsWith("www.") ? host.slice(4) : host
}

const CARD_TINT_CLASSES = [
  "td-card-tint-0",
  "td-card-tint-1",
  "td-card-tint-2",
  "td-card-tint-3",
  "td-card-tint-4",
  "td-card-tint-5",
] as const

/**
 * 按分组名称稳定映射到 6 组低饱和卡片微染色类，零对象分配
 */
export function getCardTintClass(key: string): string {
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return CARD_TINT_CLASSES[(hash >>> 0) % CARD_TINT_CLASSES.length]!
}
