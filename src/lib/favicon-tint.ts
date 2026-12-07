import * as React from "react"

const STORAGE_KEY = "bbb_favicon_tint_v1"
const MAX_CACHE_ENTRIES = 240
const SAMPLE_SIZE = 16

const FAVICON_BASE =
  typeof chrome !== "undefined" &&
  chrome.runtime &&
  typeof chrome.runtime.getURL === "function"
    ? chrome.runtime.getURL("/_favicon/")
    : null

// value 为 "r, g, b" 表示提取到主色，"" 表示黑白/无有效主色
const tintCache = new Map<string, string>()
const inflight = new Map<string, Promise<string>>()
let persistTimer: ReturnType<typeof setTimeout> | null = null
let sharedCanvas: HTMLCanvasElement | null = null
let sharedCtx: CanvasRenderingContext2D | null = null

function loadCacheOnce(): void {
  if (tintCache.size > 0) return
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, string>
    if (!parsed || typeof parsed !== "object") return
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") tintCache.set(k, v)
    }
  } catch {
    // ignore
  }
}

loadCacheOnce()

function schedulePersist(): void {
  if (persistTimer !== null) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    try {
      while (tintCache.size > MAX_CACHE_ENTRIES) {
        const firstKey = tintCache.keys().next().value
        if (firstKey === undefined) break
        tintCache.delete(firstKey)
      }
      const obj: Record<string, string> = {}
      for (const [k, v] of tintCache.entries()) {
        obj[k] = v
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj))
    } catch {
      // ignore
    }
  }, 400)
}

function getSamplingContext(): CanvasRenderingContext2D | null {
  if (sharedCtx) return sharedCtx
  if (typeof document === "undefined") return null
  sharedCanvas = document.createElement("canvas")
  sharedCanvas.width = SAMPLE_SIZE
  sharedCanvas.height = SAMPLE_SIZE
  sharedCtx = sharedCanvas.getContext("2d", { willReadFrequently: true })
  return sharedCtx
}

function extractDominantRgb(img: HTMLImageElement): string {
  const ctx = getSamplingContext()
  if (!ctx) return ""
  try {
    ctx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    const { data } = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)

    let rSum = 0
    let gSum = 0
    let bSum = 0
    let weightSum = 0

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3]!
      if (a < 120) continue
      const r = data[i]!
      const g = data[i + 1]!
      const b = data[i + 2]!

      const max = r > g ? (r > b ? r : b) : g > b ? g : b
      const min = r < g ? (r < b ? r : b) : g < b ? g : b
      const chroma = max - min
      // 跳过纯白、纯黑与低饱和中性灰，避免黑白图标染出脏灰
      if (chroma < 28 || max < 24 || min > 238) continue

      const weight = (chroma / 255) * (a / 255)
      rSum += r * weight
      gSum += g * weight
      bSum += b * weight
      weightSum += weight
    }

    if (weightSum < 1.2) return ""
    const r = Math.round(rSum / weightSum)
    const g = Math.round(gSum / weightSum)
    const b = Math.round(bSum / weightSum)
    return `${r}, ${g}, ${b}`
  } catch {
    return ""
  }
}

function sampleFaviconColor(cacheKey: string, pageUrl: string): Promise<string> {
  const cached = tintCache.get(cacheKey)
  if (cached !== undefined) return Promise.resolve(cached)

  const pending = inflight.get(cacheKey)
  if (pending) return pending

  if (
    !FAVICON_BASE ||
    (!pageUrl.startsWith("http://") && !pageUrl.startsWith("https://"))
  ) {
    return Promise.resolve("")
  }

  const src = `${FAVICON_BASE}?pageUrl=${encodeURIComponent(pageUrl)}&size=32`
  const promise = new Promise<string>((resolve) => {
    const img = new Image()
    img.decoding = "async"
    img.onload = () => {
      const rgb = extractDominantRgb(img)
      tintCache.set(cacheKey, rgb)
      schedulePersist()
      inflight.delete(cacheKey)
      resolve(rgb)
    }
    img.onerror = () => {
      tintCache.set(cacheKey, "")
      schedulePersist()
      inflight.delete(cacheKey)
      resolve("")
    }
    img.src = src
  })

  inflight.set(cacheKey, promise)
  return promise
}

export function useFaviconTint(cacheKey: string, pageUrl: string): string {
  const [rgb, setRgb] = React.useState<string>(
    () => tintCache.get(cacheKey) ?? ""
  )

  React.useEffect(() => {
    const cached = tintCache.get(cacheKey)
    if (cached !== undefined) {
      setRgb(cached)
      return
    }
    let cancelled = false
    void sampleFaviconColor(cacheKey, pageUrl).then((res) => {
      if (!cancelled) setRgb(res)
    })
    return () => {
      cancelled = true
    }
  }, [cacheKey, pageUrl])

  return rgb
}
