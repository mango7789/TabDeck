const ITEMS_KEY = "bbb_starred_items_v1"
const OVERFLOW_COUNT_KEY = "bbb_starred_overflow_v1"
const LOCAL_MIRROR_KEY = "bbb_starred_mirror_v1"
const MAX_SYNC_CHUNK_BYTES = 7000

const COMBINED_SUFFIX_RE =
  /(?:\s*[-–—|]\s*(?:飞书云文档|飞书文档|飞书知识库|飞书|Lark Docs|哔哩哔哩|YouTube|GitHub|Google\s*(?:搜索|Search))|\s*_哔哩哔哩_bilibili)+$/i

function normalizeUrl(raw) {
  const trimmed = (raw || "").trim()
  if (!trimmed) return ""
  try {
    const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`
    return new URL(withProtocol).toString()
  } catch {
    return trimmed
  }
}

function inferFolder(targetUrl) {
  if ((targetUrl || "").toLowerCase().startsWith("chrome://")) return "Chrome"
  try {
    const host = new URL(targetUrl).hostname.toLowerCase().replace(/^www\./, "")
    if (host.endsWith("feishu.cn") || host.endsWith("larksuite.com")) return "飞书"
    if (host === "github.com" || host.endsWith(".github.com")) return "GitHub"
    if (
      host.endsWith("overleaf.com") ||
      host === "arxiv.org" ||
      host.endsWith(".arxiv.org") ||
      host.endsWith("openreview.net")
    ) {
      return "论文"
    }
    if (host === "kaggle.com" || host.endsWith(".kaggle.com")) return "Kaggle"
    return undefined
  } catch {
    return undefined
  }
}

function isNewTab(tab) {
  if (!tab || !tab.url) return false
  if (tab.url.startsWith("chrome://newtab")) return true
  const ownUrl = chrome.runtime.getURL("index.html")
  return tab.url.startsWith(ownUrl)
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const all = await chrome.tabs.query({})
    for (const tab of all) {
      if (
        tab.id !== undefined &&
        isNewTab(tab) &&
        tab.groupId !== undefined &&
        tab.groupId !== -1 &&
        chrome.tabs.ungroup
      ) {
        await chrome.tabs.ungroup(tab.id)
      }
    }
  } catch {
    // ignore
  }
})

async function readAllStars() {
  const meta = await chrome.storage.sync.get([ITEMS_KEY, OVERFLOW_COUNT_KEY])
  const first = Array.isArray(meta[ITEMS_KEY]) ? meta[ITEMS_KEY] : []
  const overflow =
    typeof meta[OVERFLOW_COUNT_KEY] === "number" && meta[OVERFLOW_COUNT_KEY] > 0
      ? meta[OVERFLOW_COUNT_KEY]
      : 0
  if (overflow === 0) return { items: first, prevOverflow: 0 }

  const extraKeys = Array.from(
    { length: overflow },
    (_, i) => `${ITEMS_KEY}__${i + 1}`
  )
  const extra = await chrome.storage.sync.get(extraKeys)
  const all = [...first]
  for (const k of extraKeys) {
    if (Array.isArray(extra[k])) all.push(...extra[k])
  }
  return { items: all, prevOverflow: overflow }
}

function splitChunks(items) {
  if (items.length === 0) return [[]]
  const encoder = new TextEncoder()
  const chunks = []
  let current = []
  let currentBytes = 2
  for (const item of items) {
    const len = encoder.encode(JSON.stringify(item)).length + 1
    if (current.length > 0 && currentBytes + len > MAX_SYNC_CHUNK_BYTES) {
      chunks.push(current)
      current = [item]
      currentBytes = 2 + len
    } else {
      current.push(item)
      currentBytes += len
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

async function writeAllStars(items, prevOverflow) {
  if (chrome.storage.local) {
    void chrome.storage.local
      .set({ [LOCAL_MIRROR_KEY]: { items, updatedAt: Date.now() } })
      .catch(() => {})
  }
  const chunks = splitChunks(items)
  const overflow = Math.max(0, chunks.length - 1)
  const payload = {
    [ITEMS_KEY]: chunks[0] || [],
    [OVERFLOW_COUNT_KEY]: overflow,
  }
  for (let i = 1; i < chunks.length; i++) {
    payload[`${ITEMS_KEY}__${i}`] = chunks[i]
  }
  await chrome.storage.sync.set(payload)
  if (prevOverflow > overflow) {
    const stale = []
    for (let i = overflow + 1; i <= prevOverflow; i++) {
      stale.push(`${ITEMS_KEY}__${i}`)
    }
    if (stale.length > 0) await chrome.storage.sync.remove(stale)
  }
}

async function flashBadge(text, color) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color })
    await chrome.action.setBadgeText({ text })
    setTimeout(() => {
      void chrome.action.setBadgeText({ text: "" })
    }, 1400)
  } catch {
    // ignore
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "open-home") {
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const existing = tabs.find(isNewTab)
    if (existing && existing.id !== undefined) {
      await chrome.tabs.update(existing.id, { active: true })
    } else {
      await chrome.tabs.create({ url: chrome.runtime.getURL("index.html") })
    }
    return
  }

  if (command === "toggle-star") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab || !tab.url || isNewTab(tab)) return
    if (
      !tab.url.startsWith("http://") &&
      !tab.url.startsWith("https://") &&
      !tab.url.startsWith("chrome://")
    ) {
      return
    }
    const targetUrl = normalizeUrl(tab.url)
    if (!targetUrl) return

    const { items: list, prevOverflow } = await readAllStars()
    const exists = list.some((item) => normalizeUrl(item.url) === targetUrl)

    if (exists) {
      const next = list.filter((item) => normalizeUrl(item.url) !== targetUrl)
      await writeAllStars(next, prevOverflow)
      await flashBadge("−", "#71717a")
    } else {
      const cleanTitle =
        (tab.title || targetUrl).trim().replace(COMBINED_SUFFIX_RE, "").trim() ||
        targetUrl
      const folder = inferFolder(targetUrl)
      const nextItem = {
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: cleanTitle,
        url: targetUrl,
        ...(folder ? { folder } : {}),
        createdAt: Date.now(),
      }
      await writeAllStars([nextItem, ...list], prevOverflow)
      await flashBadge("★", "#f59e0b")
    }
  }
})
