import * as React from "react"
import { CloseIcon, SearchIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (next: string) => void
  placeholder: string
  className?: string
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [focused, setFocused] = React.useState(false)

  return (
    <div className={cn("relative w-56 max-w-full", className)}>
      <SearchIcon
        size={15}
        className={cn(
          "pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 transition-colors",
          focused ? "text-primary" : "text-muted-foreground"
        )}
      />
      <input
        ref={inputRef}
        data-tabdeck-search="true"
        type="text"
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (value) {
              e.stopPropagation()
              onChange("")
            } else {
              e.currentTarget.blur()
            }
          }
        }}
        placeholder={placeholder}
        className="h-9 w-full rounded-xl border border-border bg-card pr-8 pl-9 text-[13px] text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.025)] transition-colors outline-none placeholder:text-muted-foreground/75 focus:border-primary/50 focus:ring-2 focus:ring-ring/20"
      />
      {value ? (
        <button
          type="button"
          title="清空搜索"
          aria-label="清空搜索"
          onClick={() => {
            onChange("")
            inputRef.current?.focus()
          }}
          className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <CloseIcon size={12} />
        </button>
      ) : !focused ? (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 inline-flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-md border border-border bg-muted/70 px-1.5 font-sans text-[10px] font-medium text-muted-foreground select-none"
        >
          /
        </kbd>
      ) : null}
    </div>
  )
}
