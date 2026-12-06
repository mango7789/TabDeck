import * as React from "react"
import { extractHostFast } from "@/lib/utils"

const FAVICON_BASE =
  typeof chrome !== "undefined" &&
  chrome.runtime &&
  typeof chrome.runtime.getURL === "function"
    ? chrome.runtime.getURL("/_favicon/")
    : null

function buildChromeFaviconUrl(pageUrl: string, size: number): string | null {
  if (!FAVICON_BASE) return null
  if (!pageUrl.startsWith("http://") && !pageUrl.startsWith("https://")) {
    return null
  }
  const px = size <= 16 ? 32 : 64
  return `${FAVICON_BASE}?pageUrl=${encodeURIComponent(pageUrl)}&size=${px}`
}

function getFallbackLetter(title: string, url: string): string {
  const clean = title.trim()
  if (clean) return clean[0]!.toUpperCase()
  const host = extractHostFast(url)
  return host[0]?.toUpperCase() ?? "?"
}

export const SimpleFavicon = React.memo(function SimpleFavicon({
  url,
  title,
  size = 16,
}: {
  url: string
  title: string
  size?: number
}) {
  const src = buildChromeFaviconUrl(url, size)
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)

  if (!src || failedSrc === src) {
    return (
      <span
        style={{
          width: size,
          height: size,
          fontSize: Math.max(10, Math.round(size * 0.62)),
        }}
        className="inline-flex shrink-0 items-center justify-center rounded-[4px] bg-muted font-semibold text-muted-foreground select-none"
        aria-hidden="true"
      >
        {getFallbackLetter(title, url)}
      </span>
    )
  }

  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className="shrink-0 rounded-[4px] object-contain"
    />
  )
})
