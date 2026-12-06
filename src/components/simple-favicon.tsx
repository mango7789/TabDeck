import * as React from "react"

function buildChromeFaviconUrl(pageUrl: string, size: number): string | null {
  if (
    typeof chrome === "undefined" ||
    !chrome.runtime ||
    typeof chrome.runtime.getURL !== "function"
  ) {
    return null
  }
  try {
    const parsed = new URL(pageUrl)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    const url = new URL(chrome.runtime.getURL("/_favicon/"))
    url.searchParams.set("pageUrl", parsed.toString())
    url.searchParams.set("size", String(size <= 16 ? 32 : 64))
    return url.toString()
  } catch {
    return null
  }
}

function getFallbackLetter(title: string, url: string): string {
  const clean = title.trim()
  if (clean) return clean[0]!.toUpperCase()
  try {
    return new URL(url).hostname.replace(/^www\./, "")[0]?.toUpperCase() ?? "?"
  } catch {
    return "?"
  }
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
  const src = React.useMemo(() => buildChromeFaviconUrl(url, size), [url, size])
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <span
        style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.62)) }}
        className="inline-flex shrink-0 items-center justify-center rounded bg-muted font-medium text-muted-foreground select-none"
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
      decoding="async"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-xs object-contain"
    />
  )
})
