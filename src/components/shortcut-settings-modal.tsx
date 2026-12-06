import * as React from "react"
import { ExternalLinkIcon } from "@/components/icons"
import { Modal } from "@/components/ui/modal"
import {
  DEFAULT_IN_PAGE_SHORTCUTS,
  detectInPageShortcutConflict,
  formatShortcutDisplay,
  getChromeConflict,
  normalizeChromeShortcut,
  shortcutFromKeyboardEvent,
  type GlobalCommandInfo,
  type InPageShortcutConfig,
} from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

function openChromeShortcutsPage(): void {
  if (typeof chrome !== "undefined" && chrome.tabs?.create) {
    void chrome.tabs.create({ url: "chrome://extensions/shortcuts" })
  }
}

export function ShortcutSettingsModal({
  open,
  onClose,
  config,
  onChangeConfig,
  globalCommands,
  onRefreshGlobalCommands,
}: {
  open: boolean
  onClose: () => void
  config: InPageShortcutConfig
  onChangeConfig: (next: InPageShortcutConfig) => void
  globalCommands: GlobalCommandInfo[]
  onRefreshGlobalCommands: () => void
}) {
  const [recording, setRecording] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!open) {
      setRecording(false)
      setErrorMsg(null)
      return
    }
    onRefreshGlobalCommands()
  }, [open, onRefreshGlobalCommands])

  React.useEffect(() => {
    if (!recording) return

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.isComposing) return

      if (e.key === "Escape") {
        setRecording(false)
        setErrorMsg(null)
        return
      }

      const canonical = shortcutFromKeyboardEvent(e)
      if (!canonical) return

      const conflict = detectInPageShortcutConflict(canonical, {
        enableTabNumbers: config.enableTabNumbers,
        globalCommands,
      })
      if (conflict) {
        setErrorMsg(`${formatShortcutDisplay(canonical)}：${conflict}`)
        return
      }

      onChangeConfig({ ...config, searchKey: canonical })
      setRecording(false)
      setErrorMsg(null)
    }

    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [recording, config, globalCommands, onChangeConfig])

  const currentSearchConflict = React.useMemo(
    () =>
      detectInPageShortcutConflict(config.searchKey, {
        enableTabNumbers: config.enableTabNumbers,
        globalCommands,
      }),
    [config.searchKey, config.enableTabNumbers, globalCommands]
  )

  const handleToggleTabNumbers = (checked: boolean) => {
    if (
      checked &&
      ["1", "2", "3", "4", "5"].includes(config.searchKey)
    ) {
      setErrorMsg("搜索键与 1-5 冲突")
      return
    }
    setErrorMsg(null)
    onChangeConfig({ ...config, enableTabNumbers: checked })
  }

  const handleReset = () => {
    setRecording(false)
    setErrorMsg(null)
    onChangeConfig(DEFAULT_IN_PAGE_SHORTCUTS)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="快捷键设置"
      maxWidth="md"
    >
      <div className="flex flex-col gap-4">
        {/* 1. 全局浏览器快捷键 */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              全局快捷键
            </span>
            <button
              type="button"
              onClick={openChromeShortcutsPage}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
            >
              修改
              <ExternalLinkIcon size={11.5} />
            </button>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-background">
            {globalCommands.map((cmd) => {
              const chromeConflict = cmd.canonical
                ? getChromeConflict(cmd.canonical)
                : null
              const dupConflict =
                cmd.canonical &&
                globalCommands.some(
                  (other) =>
                    other.name !== cmd.name && other.canonical === cmd.canonical
                )
              const unmapped = !cmd.shortcut

              return (
                <div
                  key={cmd.name}
                  className="flex items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[13px] font-medium text-foreground">
                      {cmd.label}
                    </span>
                    {unmapped ? (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        未生效（可能冲突）
                      </span>
                    ) : chromeConflict ? (
                      <span className="text-[11px] text-destructive">
                        与 {chromeConflict} 冲突
                      </span>
                    ) : dupConflict ? (
                      <span className="text-[11px] text-destructive">
                        键位重复
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={openChromeShortcutsPage}
                    title="修改快捷键"
                    className={cn(
                      "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                      unmapped
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : chromeConflict || dupConflict
                          ? "border-destructive/40 bg-destructive/10 text-destructive"
                          : "border-border bg-card text-foreground hover:bg-accent"
                    )}
                  >
                    {cmd.shortcut
                      ? formatShortcutDisplay(
                          normalizeChromeShortcut(cmd.shortcut)
                        )
                      : "去设置"}
                  </button>
                </div>
              )
            })}
          </div>
        </section>

        {/* 2. 页内快捷键 */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              页内快捷键
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              恢复默认
            </button>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-background">
            <div className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[13px] font-medium text-foreground">
                  聚焦搜索框
                </span>
                {recording && (
                  <span className="text-[11px] text-primary">
                    请按键（Esc 取消）
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null)
                  setRecording((prev) => !prev)
                }}
                className={cn(
                  "min-w-[68px] shrink-0 rounded-lg border px-2.5 py-1 text-center text-xs font-medium transition-colors",
                  recording
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-foreground hover:bg-accent"
                )}
              >
                {recording
                  ? "按键…"
                  : formatShortcutDisplay(config.searchKey)}
              </button>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 select-none">
              <span className="text-[13px] font-medium text-foreground">
                1-5 切换视图
              </span>
              <input
                type="checkbox"
                checked={config.enableTabNumbers}
                onChange={(e) => handleToggleTabNumbers(e.target.checked)}
                className="size-4 accent-primary"
              />
            </label>
          </div>

          {(errorMsg || currentSearchConflict) && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2 text-xs text-destructive">
              {errorMsg || currentSearchConflict}
            </p>
          )}
        </section>

        <div className="flex justify-end pt-0.5">
          <button type="button" onClick={onClose} className="td-btn-primary">
            完成
          </button>
        </div>
      </div>
    </Modal>
  )
}
