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
