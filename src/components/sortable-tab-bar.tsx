import * as React from "react"
import type { IconProps } from "@/components/icons"
import { cn } from "@/lib/utils"

export interface SortableTabItem<T extends string> {
  id: T
  label: string
  icon: React.FC<IconProps>
  count?: number
}

interface DragSession<T extends string> {
  draggedId: T
  pointerId: number
  startX: number
  activated: boolean
  settling: boolean
  initialOrder: T[]
  previewOrder: T[]
  widths: Record<string, number>
  gap: number
  baseLeft: number
  minLeft: number
  maxRight: number
  initialDraggedLeft: number
  visualLeft: number
}

function computeSlotLeft<T extends string>(
  order: readonly T[],
  index: number,
  widths: Record<string, number>,
  gap: number,
  baseLeft: number
): number {
  let x = baseLeft
  for (let i = 0; i < index; i++) {
    x += (widths[order[i]!] ?? 0) + gap
  }
  return x
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

export function SortableTabBar<T extends string>({
  items,
  activeId,
  onSelect,
  onReorder,
}: {
  items: readonly SortableTabItem<T>[]
  activeId: T
  onSelect: (id: T) => void
  onReorder: (nextOrder: T[]) => void
}) {
  const navRef = React.useRef<HTMLElement | null>(null)
  const btnRefs = React.useRef<Map<T, HTMLButtonElement>>(new Map())
  const sessionRef = React.useRef<DragSession<T> | null>(null)
  const settleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const [, forceRender] = React.useReducer((c: number) => c + 1, 0)

  React.useEffect(
    () => () => {
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    },
    []
  )

  const flushSettleImmediately = React.useCallback(() => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current)
      settleTimerRef.current = null
    }
    const cur = sessionRef.current
    if (cur && cur.settling) {
      const finalOrder = cur.previewOrder
      sessionRef.current = null
      onReorder(finalOrder)
      forceRender()
    }
  }, [onReorder])

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    tabId: T
  ) => {
    if (e.button !== 0) return
    flushSettleImmediately()

    const initialOrder = items.map((it) => it.id)
    const widths: Record<string, number> = {}
    const lefts: number[] = []

    for (const id of initialOrder) {
      const el = btnRefs.current.get(id)
      if (!el) return
      widths[id] = el.offsetWidth
      lefts.push(el.offsetLeft)
    }

    const baseLeft = lefts[0] ?? 0
    const gap =
      initialOrder.length >= 2
        ? Math.max(
            0,
            (lefts[1] ?? 0) - ((lefts[0] ?? 0) + (widths[initialOrder[0]!] ?? 0))
          )
        : 2
    const lastIdx = initialOrder.length - 1
    const maxRight =
      computeSlotLeft(initialOrder, lastIdx, widths, gap, baseLeft) +
      (widths[initialOrder[lastIdx]!] ?? 0)

    const draggedIdx = initialOrder.indexOf(tabId)
    const initialDraggedLeft = computeSlotLeft(
      initialOrder,
      draggedIdx,
      widths,
      gap,
      baseLeft
    )

    sessionRef.current = {
      draggedId: tabId,
      pointerId: e.pointerId,
      startX: e.clientX,
      activated: false,
      settling: false,
      initialOrder,
      previewOrder: initialOrder.slice(),
      widths,
      gap,
      baseLeft,
      minLeft: baseLeft,
      maxRight,
      initialDraggedLeft,
      visualLeft: initialDraggedLeft,
    }

    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const s = sessionRef.current
    if (!s || s.settling || e.pointerId !== s.pointerId) return

    const dx = e.clientX - s.startX
    if (!s.activated) {
      if (Math.abs(dx) < 5) return
      s.activated = true
    }

    const draggedW = s.widths[s.draggedId] ?? 0
    const nextVisualLeft = clamp(
      s.initialDraggedLeft + dx,
      s.minLeft,
      Math.max(s.minLeft, s.maxRight - draggedW)
    )
    s.visualLeft = nextVisualLeft
    const visualCenter = nextVisualLeft + draggedW / 2

    // 中线跨越判定（具备天然宽度差滞回区间，彻底杜绝不等宽胶囊来回闪烁）
    let changed = true
    let guard = 0
    while (changed && guard < 8) {
      changed = false
      guard++
      const curIdx = s.previewOrder.indexOf(s.draggedId)
      if (curIdx > 0) {
        const leftId = s.previewOrder[curIdx - 1]!
        const leftSlot = computeSlotLeft(
          s.previewOrder,
          curIdx - 1,
          s.widths,
          s.gap,
          s.baseLeft
        )
        const leftMid = leftSlot + (s.widths[leftId] ?? 0) / 2
        if (visualCenter < leftMid) {
          s.previewOrder[curIdx] = leftId
          s.previewOrder[curIdx - 1] = s.draggedId
          changed = true
          continue
        }
      }
      if (curIdx < s.previewOrder.length - 1) {
        const rightId = s.previewOrder[curIdx + 1]!
        const rightSlot = computeSlotLeft(
          s.previewOrder,
          curIdx + 1,
          s.widths,
          s.gap,
          s.baseLeft
        )
        const rightMid = rightSlot + (s.widths[rightId] ?? 0) / 2
        if (visualCenter > rightMid) {
          s.previewOrder[curIdx] = rightId
          s.previewOrder[curIdx + 1] = s.draggedId
          changed = true
        }
      }
    }

    forceRender()
  }

  const finishPointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    const s = sessionRef.current
    if (!s || s.settling || e.pointerId !== s.pointerId) return

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (!s.activated) {
      const clickedId = s.draggedId
      sessionRef.current = null
      onSelect(clickedId)
      return
    }

    // 启动 140ms 磁吸归位过渡，到位后无感落盘新顺序
    const targetIdx = s.previewOrder.indexOf(s.draggedId)
    s.visualLeft = computeSlotLeft(
      s.previewOrder,
      targetIdx,
      s.widths,
      s.gap,
      s.baseLeft
    )
    s.settling = true
    forceRender()

    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null
      const cur = sessionRef.current
      if (!cur) return
      const finalOrder = cur.previewOrder
      sessionRef.current = null
      onReorder(finalOrder)
      forceRender()
    }, 145)
  }

  const s = sessionRef.current
  const isSorting = Boolean(s?.activated)

  return (
    <nav
      ref={navRef}
      role="tablist"
      aria-label="页面视图"
      className="relative inline-flex flex-wrap items-center gap-0.5 rounded-2xl border border-border bg-black/[0.035] p-1 select-none dark:bg-white/[0.045]"
    >
      {items.map((item, index) => {
        const IconComp = item.icon
        const isSelected = activeId === item.id
        const isDragged = isSorting && s?.draggedId === item.id

        let style: React.CSSProperties | undefined
        if (isSorting && s) {
          const origIdx = s.initialOrder.indexOf(item.id)
          const origLeft = computeSlotLeft(
            s.initialOrder,
            origIdx,
            s.widths,
            s.gap,
            s.baseLeft
          )
          if (item.id === s.draggedId) {
            const offset = s.visualLeft - origLeft
            style = {
              transform: `translate3d(${offset}px, 0, 0)`,
              transition: s.settling
                ? "transform 140ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 140ms ease"
                : "none",
              zIndex: 20,
            }
          } else {
            const previewIdx = s.previewOrder.indexOf(item.id)
            const targetLeft = computeSlotLeft(
              s.previewOrder,
              previewIdx,
              s.widths,
              s.gap,
              s.baseLeft
            )
            const offset = targetLeft - origLeft
            style = {
              transform:
                offset !== 0 ? `translate3d(${offset}px, 0, 0)` : undefined,
              transition: "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)",
            }
          }
        }

        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) btnRefs.current.set(item.id, el)
              else btnRefs.current.delete(item.id)
            }}
            type="button"
            role="tab"
            title={`${item.label}（快捷键 ${index + 1}，左右按住拖动排序）`}
            aria-selected={isSelected}
            style={style}
            onDragStart={(e) => e.preventDefault()}
            onPointerDown={(e) => handlePointerDown(e, item.id)}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onSelect(item.id)
              }
            }}
            className={cn(
              "relative inline-flex touch-none items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-medium select-none",
              !isSorting && "transition-[background-color,color,box-shadow]",
              isSelected
                ? "bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                : "text-muted-foreground hover:text-foreground",
              isDragged &&
                !s?.settling &&
                "cursor-grabbing bg-card text-foreground shadow-[0_6px_18px_rgba(0,0,0,0.14)] ring-1 ring-primary/35"
            )}
          >
            <IconComp
              size={15}
              className={isSelected ? "text-primary" : undefined}
            />
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  "ml-0.5 rounded-full px-1.5 py-px text-[11px] leading-tight font-medium tabular-nums",
                  isSelected
                    ? "bg-primary/12 text-primary"
                    : "bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]"
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
