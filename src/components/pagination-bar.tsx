import * as React from "react"

export function PaginationBar({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (next: number) => void
}) {
  const [inputVal, setInputVal] = React.useState(String(page))

  React.useEffect(() => {
    setInputVal(String(page))
  }, [page])

  if (totalPages <= 1) return null

  const commit = () => {
    const parsed = parseInt(inputVal, 10)
    if (!Number.isNaN(parsed)) {
      const clamped = Math.min(totalPages, Math.max(1, parsed))
      onChange(clamped)
      setInputVal(String(clamped))
    } else {
      setInputVal(String(page))
    }
  }

  return (
    <div className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-border bg-card/90 px-2 py-1.5 shadow-[0_4px_18px_rgba(0,0,0,0.08)] backdrop-blur-md">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(1)}
        title="第一页"
        className="rounded-xl px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-35"
      >
        首页
      </button>
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
        className="rounded-xl px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-35"
      >
        上一页
      </button>

      <div className="flex items-center gap-1 px-1.5 text-xs text-muted-foreground tabular-nums">
        <input
          type="text"
          inputMode="numeric"
          aria-label="输入页码"
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value.replace(/[^\d]/g, ""))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commit()
              e.currentTarget.blur()
            }
          }}
          className="h-6 w-11 rounded-lg border border-border bg-background/80 px-1 text-center text-xs font-medium text-foreground outline-none focus:border-ring"
        />
        <span>/</span>
        <span>{totalPages}</span>
      </div>

      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
        className="rounded-xl px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-35"
      >
        下一页
      </button>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onChange(totalPages)}
        title="最后一页"
        className="rounded-xl px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-35"
      >
        末页
      </button>
    </div>
  )
}
