const ITEMS_KEY = "bbb_starred_items_v1"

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

function isNewTab(tab) {
  if (!tab || !tab.url) return false
  if (tab.url.startsWith("chrome://newtab")) return true
  const ownUrl = chrome.runtime.getURL("index.html")
  return tab.url.startsWith(ownUrl)
}

async function flashBadge(text, color) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color })
    await chrome.action.setBadgeText({ text })
    setTimeout(() => {
      void chrome.action.setBadgeText({ text: "" })
    }, 1600)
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
    const targetUrl = normalizeUrl(tab.url)
    if (!targetUrl) return

    const res = await chrome.storage.sync.get(ITEMS_KEY)
    const list = Array.isArray(res[ITEMS_KEY]) ? res[ITEMS_KEY] : []
    const exists = list.some((item) => normalizeUrl(item.url) === targetUrl)

    let next
    if (exists) {
      next = list.filter((item) => normalizeUrl(item.url) !== targetUrl)
      await chrome.storage.sync.set({ [ITEMS_KEY]: next })
      await flashBadge("-", "#71717a")
    } else {
      const cleanTitle = (tab.title || targetUrl)
        .trim()
        .replace(/\s*[-–—|]\s*(飞书云文档|飞书文档|飞书知识库|飞书|Lark Docs|哔哩哔哩|YouTube|Google\s*(搜索|Search))$/i, "")
        .replace(/\s*_哔哩哔哩_bilibili$/i, "")
        .trim() || targetUrl
      const nextItem = {
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: cleanTitle,
        url: targetUrl,
        createdAt: Date.now(),
      }
      next = [nextItem, ...list]
      await chrome.storage.sync.set({ [ITEMS_KEY]: next })
      await flashBadge("★", "#f59e0b")
    }
  }
})
