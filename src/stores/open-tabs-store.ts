import { create } from "zustand"
import { cleanPageTitle } from "@/lib/clean-title"
import { getDomainGroup } from "@/lib/site-meta"
import { normalizeStarUrl } from "@/stores/starred-store"

const TRACKING_PARAM_EXACT = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "spm_id_from",
  "vd_source",
  "from_source",
  "create_from",
  "fromscene",
  "share_token",
])

const TRACKING_FROM_VALUES = new Set([
  "wiki",
  "from_copylink",
  "copylink",
  "search",
])

const TRACKING_QUERY_HINT_RE =
  /(?:^|&)(?:utm_|spm_id_from=|vd_source=|from_source=|create_from=|fromscene=|share_token=|from=)/i

const canonicalOpenUrlCache = new Map<string, string>()
const siteEntryKeyCache = new Map<string, string>()

const SITE_ENTRY_PATHS = new Set([
  "/home",
  "/app",
  "/new",
  "/explore",
  "/project",
  "/projects",
  "/index.html",
  "/index.htm",
  "/zh",
  "/zh-cn",
  "/zh-hans",
  "/en",
  "/en-us",
  "/mail",
  "/drive",
  "/drive/my-drive",
])

const GOOGLE_ACCOUNT_ENTRY_PATH_RE =
  /^\/(?:mail\/u\/\d+|drive\/u\/\d+(?:\/my-drive)?)$/

function hasNonTrackingSearchParams(searchParams: URLSearchParams): boolean {
  for (const [k, v] of searchParams.entries()) {
    const lower = k.toLowerCase()
    if (
      lower.startsWith("utm_") ||
      TRACKING_PARAM_EXACT.has(lower) ||
      (lower === "from" && TRACKING_FROM_VALUES.has(v.toLowerCase()))
    ) {
      continue
    }
    return true
  }
  return false
}

export function getSiteEntryMatchKey(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ""
  const lowerPrefix = trimmed.slice(0, 8).toLowerCase()
  if (
    !lowerPrefix.startsWith("https://") &&
    !lowerPrefix.startsWith("http://")
  ) {
    return ""
  }
  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "")
    if (!host) return ""
    const port = parsed.port
    const isDefaultPort =
      !port ||
      (parsed.protocol === "http:" && port === "80") ||
      (parsed.protocol === "https:" && port === "443")
    if (!isDefaultPort) {
      return `host:${host}:${port}`
    }
    const domainGroup = getDomainGroup(trimmed)
    // Google 系未独立命名的子产品（如 drive / colab / translate）按子域名隔离，避免互相误亮
    if (domainGroup === "Google") {
      return `host:${host}`
    }
    return domainGroup ? `domain:${domainGroup}` : `host:${host}`
  } catch {
    return ""
  }
}

export function isSiteEntryUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  const lowerPrefix = trimmed.slice(0, 8).toLowerCase()
  if (
    !lowerPrefix.startsWith("https://") &&
    !lowerPrefix.startsWith("http://")
  ) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (hasNonTrackingSearchParams(parsed.searchParams)) return false

    const rawHash = parsed.hash ? parsed.hash.slice(1).replace(/\/+$/, "") : ""
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, "")

    if (!path) {
      if (rawHash && (rawHash.includes("/") || rawHash.includes("?"))) {
        return false
      }
      return true
    }

    if (SITE_ENTRY_PATHS.has(path)) {
      return !rawHash || (!rawHash.includes("/") && !rawHash.includes("?"))
    }

    if (GOOGLE_ACCOUNT_ENTRY_PATH_RE.test(path)) {
      return !rawHash || rawHash.toLowerCase() === "inbox"
    }

    return false
  } catch {
    return false
  }
}

export function getOpenSiteEntryKey(rawUrl: string): string {
  const cached = siteEntryKeyCache.get(rawUrl)
  if (cached !== undefined) return cached

  const result = isSiteEntryUrl(rawUrl) ? getSiteEntryMatchKey(rawUrl) : ""
  if (siteEntryKeyCache.size > 4000) {
    siteEntryKeyCache.clear()
  }
  siteEntryKeyCache.set(rawUrl, result)
  return result
}

function fastNormalizeHttpNoTracking(raw: string): string {
  const isHttp = raw.startsWith("http://")
  const protoEnd = isHttp ? 7 : 8
  let slashIdx = raw.indexOf("/", protoEnd)
  const qIdx = raw.indexOf("?", protoEnd)
  if (qIdx !== -1 && (slashIdx === -1 || qIdx < slashIdx)) {
    slashIdx = qIdx
  }
  const rawHost =
    slashIdx === -1 ? raw.slice(protoEnd) : raw.slice(protoEnd, slashIdx)
  let host = rawHost.toLowerCase()
  if (host.startsWith("www.")) host = host.slice(4)
  const rest = slashIdx === -1 ? "" : raw.slice(slashIdx)
  return `https://${host}${rest}`.replace(/\/+$/, "")
}

const HASH_ROUTE_HOSTS = new Set([
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  "outlook.office365.com",
  "mail.qq.com",
  "exmail.qq.com",
  "mail.163.com",
  "mail.126.com",
  "web.telegram.org",
])

function shouldKeepHash(host: string, rawHash: string): boolean {
  if (!rawHash) return false
  if (HASH_ROUTE_HOSTS.has(host)) return true
  return (
    rawHash.includes("/") || rawHash.includes("?") || rawHash.includes("=")
  )
}

function extractNormalizedHost(urlWithHttpsPrefix: string): string {
  const protoEnd = urlWithHttpsPrefix.startsWith("http://") ? 7 : 8
  let end = urlWithHttpsPrefix.indexOf("/", protoEnd)
  const qIdx = urlWithHttpsPrefix.indexOf("?", protoEnd)
  if (qIdx !== -1 && (end === -1 || qIdx < end)) end = qIdx
  const rawHost =
    end === -1
      ? urlWithHttpsPrefix.slice(protoEnd)
      : urlWithHttpsPrefix.slice(protoEnd, end)
  const lower = rawHost.toLowerCase()
  return lower.startsWith("www.") ? lower.slice(4) : lower
}

export function canonicalizeOpenUrl(rawUrl: string): string {
  const cached = canonicalOpenUrlCache.get(rawUrl)
  if (cached !== undefined) return cached

  const trimmed = rawUrl.trim()
  if (!trimmed) return ""

  const hashIdx = trimmed.indexOf("#")
  const noHash = hashIdx === -1 ? trimmed : trimmed.slice(0, hashIdx)
  const rawHash =
    hashIdx === -1 ? "" : trimmed.slice(hashIdx + 1).replace(/\/+$/, "")

  let result: string
  const lowerPrefix = noHash.slice(0, 8).toLowerCase()
  const isHttpOrHttps =
    lowerPrefix.startsWith("https://") || lowerPrefix.startsWith("http://")

  if (isHttpOrHttps) {
    const normalizedInput = lowerPrefix.startsWith("http://")
      ? `http://${noHash.slice(7)}`
      : `https://${noHash.slice(8)}`
    const host = extractNormalizedHost(normalizedInput)
    const qIdx = noHash.indexOf("?")
    if (qIdx === -1 || !TRACKING_QUERY_HINT_RE.test(noHash.slice(qIdx + 1))) {
      result = fastNormalizeHttpNoTracking(normalizedInput)
    } else {
      try {
        const parsed = new URL(noHash)
        parsed.protocol = "https:"
        parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "")
        parsed.hash = ""
        const keys = Array.from(parsed.searchParams.keys())
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i]!
          const lower = k.toLowerCase()
          if (
            lower.startsWith("utm_") ||
            TRACKING_PARAM_EXACT.has(lower) ||
            (lower === "from" &&
              TRACKING_FROM_VALUES.has(
                (parsed.searchParams.get(k) ?? "").toLowerCase()
              ))
          ) {
            parsed.searchParams.delete(k)
          }
        }
        result = parsed.toString().replace(/\/+$/, "")
      } catch {
        result = noHash.replace(/\/+$/, "")
      }
    }
    if (shouldKeepHash(host, rawHash)) {
      result = `${result}#${rawHash}`
    }
  } else {
    result = normalizeStarUrl(noHash).replace(/\/+$/, "")
    if (rawHash && shouldKeepHash("", rawHash)) {
      result = `${result}#${rawHash}`
    }
  }

  if (canonicalOpenUrlCache.size > 4000) {
    canonicalOpenUrlCache.clear()
  }
  canonicalOpenUrlCache.set(rawUrl, result)
  return result
}

export interface OpenTabEntry {
  id: number
  windowId: number
  title: string
  url: string
  domainGroup: string
  siteEntryKey: string
  active: boolean
  audible: boolean
  muted: boolean
  lastAccessed: number
}

interface OpenTabsState {
  tabs: OpenTabEntry[]
  openUrlSet: ReadonlySet<string>
  openDomainSet: ReadonlySet<string>
  openSiteEntrySet: ReadonlySet<string>
  otherNewTabIds: number[]
  dismissedOtherNewTabs: boolean
  startSync: () => void
  dismissOtherNewTabs: () => void
  closeOtherNewTabs: () => Promise<void>
  toggleTabMute: (tabId: number, muted: boolean) => Promise<void>
}

function isNewTabUrl(url?: string): boolean {
  if (!url) return false
  if (url.startsWith("chrome://newtab")) return true
  if (
    typeof chrome !== "undefined" &&
    chrome.runtime?.id &&
    url.startsWith(`chrome-extension://${chrome.runtime.id}/index.html`)
  ) {
    return true
  }
  return false
}

function isTrackableTab(tab: chrome.tabs.Tab): tab is chrome.tabs.Tab & {
  id: number
  url: string
} {
  if (tab.id === undefined || !tab.url) return false
  if (tab.url.startsWith("chrome://newtab")) return false
  if (tab.url.startsWith("chrome-extension://")) return false
  if (tab.url === "about:blank") return false
  return true
}

function sameNumberArray(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function sameTabList(
  a: readonly OpenTabEntry[],
  b: readonly OpenTabEntry[]
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!
    const y = b[i]!
    if (
      x.id !== y.id ||
      x.url !== y.url ||
      x.title !== y.title ||
      x.active !== y.active ||
      x.audible !== y.audible ||
      x.muted !== y.muted ||
      x.windowId !== y.windowId ||
      Math.floor(x.lastAccessed / 60_000) !==
        Math.floor(y.lastAccessed / 60_000)
    ) {
      return false
    }
  }
  return true
}

let started = false
let currentSelfTabId: number | undefined
let currentSelfWindowId: number | undefined
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let dirtyWhileHidden = false

export const useOpenTabsStore = create<OpenTabsState>((set, get) => {
  const runQuery = async () => {
    if (typeof chrome === "undefined" || !chrome.tabs) return
    try {
      if (currentSelfTabId === undefined) {
        const self = await chrome.tabs.getCurrent()
        currentSelfTabId = self?.id
        currentSelfWindowId = self?.windowId
      }

      const all = await chrome.tabs.query({})
      const nextOtherIds: number[] = []
      const nextTabs: OpenTabEntry[] = []

      for (let i = 0; i < all.length; i++) {
        const t = all[i]!
        if (
          t.id !== undefined &&
          t.id !== currentSelfTabId &&
          (currentSelfWindowId === undefined ||
            t.windowId === currentSelfWindowId) &&
          isNewTabUrl(t.url)
        ) {
          nextOtherIds.push(t.id)
          continue
        }
        if (!isTrackableTab(t)) continue
        nextTabs.push({
          id: t.id,
          windowId: t.windowId,
          title: cleanPageTitle(t.title || t.url),
          url: t.url,
          domainGroup: getDomainGroup(t.url),
          siteEntryKey: getSiteEntryMatchKey(t.url),
          active: Boolean(t.active),
          audible: Boolean(t.audible),
          muted: Boolean(t.mutedInfo?.muted),
          lastAccessed:
            (t as chrome.tabs.Tab & { lastAccessed?: number }).lastAccessed ?? 0,
        })
      }

      nextTabs.sort((a, b) => b.lastAccessed - a.lastAccessed)

      const cur = get()
      const tabsUnchanged = sameTabList(cur.tabs, nextTabs)
      const othersUnchanged = sameNumberArray(cur.otherNewTabIds, nextOtherIds)
      if (tabsUnchanged && othersUnchanged) return

      let nextOpenSet: Set<string> | undefined
      let nextDomainSet: Set<string> | undefined
      let nextSiteEntrySet: Set<string> | undefined
      if (!tabsUnchanged) {
        nextOpenSet = new Set<string>()
        nextDomainSet = new Set<string>()
        nextSiteEntrySet = new Set<string>()
        for (let i = 0; i < nextTabs.length; i++) {
          const entry = nextTabs[i]!
          const key = canonicalizeOpenUrl(entry.url)
          if (key) nextOpenSet.add(key)
          if (entry.domainGroup) nextDomainSet.add(entry.domainGroup)
          if (entry.siteEntryKey) nextSiteEntrySet.add(entry.siteEntryKey)
        }
      }

      set({
        ...(tabsUnchanged
          ? {}
          : {
              tabs: nextTabs,
              openUrlSet: nextOpenSet,
              openDomainSet: nextDomainSet,
              openSiteEntrySet: nextSiteEntrySet,
            }),
        ...(othersUnchanged
          ? {}
          : {
              otherNewTabIds: nextOtherIds,
              ...(nextOtherIds.length === 0
                ? { dismissedOtherNewTabs: false }
                : {}),
            }),
      })
    } catch {
      // ignore
    }
  }

  const scheduleQuery = () => {
    if (typeof document !== "undefined" && document.hidden) {
      dirtyWhileHidden = true
      return
    }
    if (debounceTimer !== null) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      void runQuery()
    }, 60)
  }

  return {
    tabs: [],
    openUrlSet: new Set<string>(),
    openDomainSet: new Set<string>(),
    openSiteEntrySet: new Set<string>(),
    otherNewTabIds: [],
    dismissedOtherNewTabs: false,

    startSync: () => {
      if (started) return
      started = true
      if (typeof chrome === "undefined" || !chrome.tabs) return

      void runQuery()

      chrome.tabs.onCreated.addListener(scheduleQuery)
      chrome.tabs.onRemoved.addListener(scheduleQuery)
      chrome.tabs.onMoved.addListener(scheduleQuery)
      chrome.tabs.onActivated?.addListener(scheduleQuery)
      chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
        if (
          changeInfo.status === "complete" ||
          changeInfo.title !== undefined ||
          changeInfo.url !== undefined ||
          changeInfo.audible !== undefined ||
          changeInfo.mutedInfo !== undefined
        ) {
          scheduleQuery()
        }
      })

      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", () => {
          if (!document.hidden && dirtyWhileHidden) {
            dirtyWhileHidden = false
            void runQuery()
          }
        })
      }
    },

    dismissOtherNewTabs: () => set({ dismissedOtherNewTabs: true }),

    closeOtherNewTabs: async () => {
      const ids = get().otherNewTabIds
      if (ids.length === 0 || typeof chrome === "undefined" || !chrome.tabs) {
        return
      }
      set({ otherNewTabIds: [], dismissedOtherNewTabs: false })
      try {
        await chrome.tabs.remove(ids)
      } catch {
        void runQuery()
      }
    },

    toggleTabMute: async (tabId: number, muted: boolean) => {
      if (typeof chrome === "undefined" || !chrome.tabs) return
      set((s) => ({
        tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, muted } : t)),
      }))
      try {
        await chrome.tabs.update(tabId, { muted })
      } catch {
        void runQuery()
      }
    },
  }
})
