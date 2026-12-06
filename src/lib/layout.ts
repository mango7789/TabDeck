import * as React from "react"
import { cn } from "@/lib/utils"

const queriesCache = new Map<string, MediaQueryList>()

function getMql(query: string): MediaQueryList | null {
  if (typeof window === "undefined" || !window.matchMedia) return null
  let mql = queriesCache.get(query)
  if (!mql) {
    mql = window.matchMedia(query)
    queriesCache.set(query, mql)
  }
  return mql
}

/**
 * 基于 matchMedia 的零高频触发响应式列数 Hook：
 * 仅在跨越 640px / 1024px 断点瞬间更新一次，窗口连续拖拽缩放零重渲染。
 */
export function useResponsiveCols(maxCols: 3 | 4): number {
  const compute = React.useCallback(() => {
    const lg = getMql("(min-width: 1024px)")
    if (lg?.matches) return maxCols
    const sm = getMql("(min-width: 640px)")
    if (sm?.matches) return Math.min(2, maxCols)
    return 1
  }, [maxCols])

  const [cols, setCols] = React.useState(compute)

  React.useEffect(() => {
    const lg = getMql("(min-width: 1024px)")
    const sm = getMql("(min-width: 640px)")
    if (!lg || !sm) return
    const onChange = () => setCols(compute())
    onChange()
    lg.addEventListener("change", onChange)
    sm.addEventListener("change", onChange)
    return () => {
      lg.removeEventListener("change", onChange)
      sm.removeEventListener("change", onChange)
    }
  }, [compute])

  return cols
}

export function distributeMasonry<T>(
  items: readonly T[],
  colCount: number,
  estimateWeight: (item: T) => number
): T[][] {
  const cols: T[][] = Array.from({ length: colCount }, () => [])
  if (colCount <= 1) {
    cols[0] = items.slice()
    return cols
  }
  const heights = new Array<number>(colCount).fill(0)
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx]!
    let minIdx = 0
    for (let i = 1; i < colCount; i++) {
      if (heights[i]! < heights[minIdx]!) minIdx = i
    }
    cols[minIdx]!.push(item)
    heights[minIdx]! += estimateWeight(item)
  }
  return cols
}

export { cn }
