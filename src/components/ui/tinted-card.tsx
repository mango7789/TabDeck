import * as React from "react"
import { useFaviconTint } from "@/lib/favicon-tint"
import { cn, extractHostFast, getCardTintClass } from "@/lib/utils"

export interface TintedCardProps
  extends React.ComponentPropsWithoutRef<"section"> {
  sampleUrl?: string
  fallbackKey?: string
  disableFaviconTint?: boolean
}

export const TintedCard = React.memo(function TintedCard({
  sampleUrl = "",
  fallbackKey,
  disableFaviconTint = false,
  className,
  style,
  children,
  ...rest
}: TintedCardProps) {
  const effectiveUrl = disableFaviconTint ? "" : sampleUrl
  const hostKey = effectiveUrl ? extractHostFast(effectiveUrl) : ""
  const tintRgb = useFaviconTint(hostKey, effectiveUrl)

  const mergedStyle = tintRgb
    ? ({
        ...style,
        "--card-tint-rgb": tintRgb,
      } as React.CSSProperties)
    : style

  return (
    <section
      {...rest}
      style={mergedStyle}
      className={cn(
        "td-card-interactive",
        tintRgb
          ? "td-card-favicon-tint"
          : fallbackKey
            ? getCardTintClass(fallbackKey)
            : undefined,
        className
      )}
    >
      {children}
    </section>
  )
})
