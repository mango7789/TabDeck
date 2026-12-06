export interface InPageShortcutConfig {
  searchKey: string
  enableTabNumbers: boolean
}

export const DEFAULT_IN_PAGE_SHORTCUTS: InPageShortcutConfig = {
  searchKey: "/",
  enableTabNumbers: true,
}

const STORAGE_KEY = "bbb_shortcuts_v1"

export const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)

export function readInPageShortcuts(): InPageShortcutConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<InPageShortcutConfig>
      return {
        searchKey:
          typeof parsed.searchKey === "string" && parsed.searchKey.trim()
            ? parsed.searchKey.trim()
            : DEFAULT_IN_PAGE_SHORTCUTS.searchKey,
        enableTabNumbers:
          typeof parsed.enableTabNumbers === "boolean"
            ? parsed.enableTabNumbers
            : DEFAULT_IN_PAGE_SHORTCUTS.enableTabNumbers,
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_IN_PAGE_SHORTCUTS
}

export function writeInPageShortcuts(next: InPageShortcutConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    void chrome.storage.sync.set({ [STORAGE_KEY]: next }).catch(() => {})
  }
}

export async function hydrateInPageShortcutsFromSync(): Promise<InPageShortcutConfig | null> {
  if (typeof chrome === "undefined" || !chrome.storage?.sync) return null
  try {
    const res = await chrome.storage.sync.get(STORAGE_KEY)
    const raw = res[STORAGE_KEY] as Partial<InPageShortcutConfig> | undefined
    if (!raw || typeof raw !== "object") return null
    const merged: InPageShortcutConfig = {
      searchKey:
        typeof raw.searchKey === "string" && raw.searchKey.trim()
          ? raw.searchKey.trim()
          : DEFAULT_IN_PAGE_SHORTCUTS.searchKey,
      enableTabNumbers:
        typeof raw.enableTabNumbers === "boolean"
          ? raw.enableTabNumbers
          : DEFAULT_IN_PAGE_SHORTCUTS.enableTabNumbers,
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
    } catch {
      // ignore
    }
    return merged
  } catch {
    return null
  }
}

const MODIFIER_KEYS = new Set([
  "Meta",
  "Control",
  "Alt",
  "Shift",
  "CapsLock",
  "OS",
])

function normalizeKeyToken(e: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null

  if (e.code.startsWith("Key") && e.code.length === 4) {
    return e.code.slice(3).toUpperCase()
  }
  if (e.code.startsWith("Digit") && e.code.length === 6) {
    return e.code.slice(5)
  }
  if (e.code === "Slash") return "/"
  if (e.code === "Backslash") return "\\"
  if (e.code === "Period") return "."
  if (e.code === "Comma") return ","
  if (e.code === "Semicolon") return ";"
  if (e.code === "Quote") return "'"
  if (e.code === "BracketLeft") return "["
  if (e.code === "BracketRight") return "]"
  if (e.code === "Minus") return "-"
  if (e.code === "Equal") return "="
  if (e.code === "Backquote") return "`"
  if (e.code === "Space") return "Space"

  if (e.key.length === 1) return e.key.toUpperCase()
  return e.key
}

/**
 * 将 KeyboardEvent 转为内部标准键串，如 "Meta+K"、"Alt+B"、"/"
 */
export function shortcutFromKeyboardEvent(e: KeyboardEvent): string | null {
  const key = normalizeKeyToken(e)
  if (!key) return null

  const parts: string[] = []
  if (e.metaKey) parts.push("Meta")
  if (e.ctrlKey) parts.push("Ctrl")
  if (e.altKey) parts.push("Alt")
  if (e.shiftKey) {
    // 单字符符号本身由 Shift 产生时无需重复带 Shift（如 ?）
    const isShiftedCharOnly =
      parts.length === 0 && e.key.length === 1 && e.key !== key
    if (!isShiftedCharOnly) parts.push("Shift")
  }
  parts.push(key)
  return parts.join("+")
}

export function matchesShortcutEvent(
  e: KeyboardEvent,
  canonical: string
): boolean {
  const actual = shortcutFromKeyboardEvent(e)
  return actual !== null && actual === canonical
}

/**
 * 将 chrome.commands 返回的快捷键字符串（如 "⌥B"、"⌘⇧K"、"Alt+B"、"Ctrl+Shift+S"）
 * 统一转为内部标准键串，便于与页内/Chrome 冲突表比对。
 */
export function normalizeChromeShortcut(raw?: string): string {
  if (!raw) return ""
  const trimmed = raw.trim()
  if (!trimmed) return ""

  // macOS 上 Chrome 返回类似 "⌥B"、"⌘⇧K"、"⌃⌥S"
  if (/[⌘⌥⌃⇧]/.test(trimmed)) {
    const parts: string[] = []
    if (trimmed.includes("⌘")) parts.push("Meta")
    if (trimmed.includes("⌃")) parts.push("Ctrl")
    if (trimmed.includes("⌥")) parts.push("Alt")
    if (trimmed.includes("⇧")) parts.push("Shift")
    const keyPart = trimmed.replace(/[⌘⌥⌃⇧+\s]/g, "")
    if (keyPart) parts.push(keyPart.length === 1 ? keyPart.toUpperCase() : keyPart)
    return parts.join("+")
  }

  const rawParts = trimmed.split("+").map((p) => p.trim()).filter(Boolean)
  const mods: string[] = []
  let key = ""
  for (const p of rawParts) {
    const lower = p.toLowerCase()
    if (lower === "command" || lower === "meta" || lower === "macctrl") {
      mods.push(lower === "macctrl" ? "Ctrl" : "Meta")
    } else if (lower === "ctrl" || lower === "control") {
      mods.push("Ctrl")
    } else if (lower === "alt" || lower === "option") {
      mods.push("Alt")
    } else if (lower === "shift") {
      mods.push("Shift")
    } else {
      key = p.length === 1 ? p.toUpperCase() : p
    }
  }
  const ordered: string[] = []
  if (mods.includes("Meta")) ordered.push("Meta")
  if (mods.includes("Ctrl")) ordered.push("Ctrl")
  if (mods.includes("Alt")) ordered.push("Alt")
  if (mods.includes("Shift")) ordered.push("Shift")
  if (key) ordered.push(key)
  return ordered.join("+")
}

export function formatShortcutDisplay(canonical: string): string {
  if (!canonical) return "未设置"
  const parts = canonical.split("+")
  if (IS_MAC) {
    return parts
      .map((p) => {
        if (p === "Meta") return "⌘"
        if (p === "Ctrl") return "⌃"
        if (p === "Alt") return "⌥"
        if (p === "Shift") return "⇧"
        if (p === "Space") return "Space"
        return p
      })
      .join("")
  }
  return parts
    .map((p) => (p === "Meta" ? "Win" : p))
    .join("+")
}

const MAC_CHROME_RESERVED: Record<string, string> = {
  "Meta+T": "Chrome 新建标签页",
  "Meta+W": "Chrome 关闭标签页",
  "Meta+N": "Chrome 新建窗口",
  "Meta+Q": "退出 Chrome",
  "Meta+H": "隐藏 Chrome",
  "Meta+M": "最小化窗口",
  "Meta+L": "Chrome 聚焦地址栏",
  "Meta+R": "Chrome 刷新页面",
  "Meta+F": "Chrome 页内查找",
  "Meta+G": "Chrome 查找下一个",
  "Meta+D": "Chrome 添加书签",
  "Meta+Y": "Chrome 历史记录",
  "Meta+J": "Chrome 下载内容",
  "Meta+P": "Chrome 打印",
  "Meta+S": "Chrome 保存网页",
  "Meta+O": "Chrome 打开文件",
  "Meta+U": "Chrome 查看源码",
  "Meta+,": "Chrome 设置",
  "Meta+C": "系统复制",
  "Meta+V": "系统粘贴",
  "Meta+X": "系统剪切",
  "Meta+A": "系统全选",
  "Meta+Z": "系统撤销",
  "Meta+Shift+T": "Chrome 恢复关闭的标签页",
  "Meta+Shift+N": "Chrome 无痕窗口",
  "Meta+Shift+B": "Chrome 书签栏开关",
  "Meta+Shift+W": "Chrome 关闭窗口",
  "Meta+Shift+R": "Chrome 强制刷新",
  "Meta+Alt+I": "Chrome 开发者工具",
  "Meta+Alt+J": "Chrome 控制台",
  "Meta+Alt+C": "Chrome 检查元素",
  "Ctrl+Tab": "Chrome 切换下一个标签页",
  "Ctrl+Shift+Tab": "Chrome 切换上一个标签页",
}

const WIN_CHROME_RESERVED: Record<string, string> = {
  "Ctrl+T": "Chrome 新建标签页",
  "Ctrl+W": "Chrome 关闭标签页",
  "Ctrl+N": "Chrome 新建窗口",
  "Ctrl+L": "Chrome 聚焦地址栏",
  "Ctrl+R": "Chrome 刷新页面",
  "Ctrl+F": "Chrome 页内查找",
  "Ctrl+G": "Chrome 查找下一个",
  "Ctrl+D": "Chrome 添加书签",
  "Ctrl+H": "Chrome 历史记录",
  "Ctrl+J": "Chrome 下载内容",
  "Ctrl+P": "Chrome 打印",
  "Ctrl+S": "Chrome 保存网页",
  "Ctrl+O": "Chrome 打开文件",
  "Ctrl+U": "Chrome 查看源码",
  "Ctrl+C": "系统复制",
  "Ctrl+V": "系统粘贴",
  "Ctrl+X": "系统剪切",
  "Ctrl+A": "系统全选",
  "Ctrl+Z": "系统撤销",
  "Ctrl+Shift+T": "Chrome 恢复关闭的标签页",
  "Ctrl+Shift+N": "Chrome 无痕窗口",
  "Ctrl+Shift+B": "Chrome 书签栏开关",
  "Ctrl+Shift+I": "Chrome 开发者工具",
  "Ctrl+Shift+J": "Chrome 控制台",
  "Ctrl+Tab": "Chrome 切换下一个标签页",
  "Alt+F4": "关闭窗口",
}

const ALWAYS_DISALLOWED = new Set([
  "Escape",
  "Enter",
  "Tab",
  "Backspace",
  "Delete",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
])

export function getChromeConflict(canonical: string): string | null {
  if (!canonical) return null
  const table = IS_MAC ? MAC_CHROME_RESERVED : WIN_CHROME_RESERVED
  return table[canonical] ?? null
}

export interface GlobalCommandInfo {
  name: string
  label: string
  shortcut: string
  canonical: string
}

export function detectInPageShortcutConflict(
  canonical: string,
  opts: {
    enableTabNumbers: boolean
    globalCommands: GlobalCommandInfo[]
  }
): string | null {
  if (!canonical) return "无效按键"
  if (ALWAYS_DISALLOWED.has(canonical)) {
    return "该按键不可绑定"
  }

  const chromeConflict = getChromeConflict(canonical)
  if (chromeConflict) {
    return `与 ${chromeConflict} 冲突`
  }

  if (
    opts.enableTabNumbers &&
    (canonical === "1" ||
      canonical === "2" ||
      canonical === "3" ||
      canonical === "4" ||
      canonical === "5")
  ) {
    return "与页内「1-5 切换视图」冲突"
  }

  const quickSearchKey = IS_MAC ? "Meta+K" : "Ctrl+K"
  if (canonical === quickSearchKey) {
    return "与页内「跨面板快搜」冲突"
  }

  const globalHit = opts.globalCommands.find((c) => c.canonical === canonical)
  if (globalHit) {
    return `与全局「${globalHit.label}」冲突`
  }

  return null
}
