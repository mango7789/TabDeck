import * as React from "react"
import { cn } from "@/lib/utils"
import {
  canonicalizeOpenUrl,
  useOpenTabsStore,
} from "@/stores/open-tabs-store"

export function useIsUrlOpen(url: string): boolean {
  const key = React.useMemo(() => canonicalizeOpenUrl(url), [url])
  return useOpenTabsStore((s) => (key ? s.openUrlSet.has(key) : false))
}

export const OpenStatusBadge = React.memo(function OpenStatusBadge({
  className,
}: {
  className?: string
}) {
  return (
    <span
      title="该页面当前已打开，点击将直接切换过去"
      aria-label="已打开"
      className={cn(
        "pointer-events-none size-[6px] shrink-0 rounded-full bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.55)] dark:bg-emerald-400",
        className
      )}
    />
  )
})
