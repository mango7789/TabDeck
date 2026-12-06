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
      if (tab.id === undefined || !isNewTab(tab)) continue
      if (
        tab.groupId !== undefined &&
        tab.groupId !== -1 &&
        chrome.tabs.ungroup
      ) {
        await chrome.tabs.ungroup(tab.id)
      }
      await chrome.tabs.reload(tab.id)
    }
  } catch {
    // ignore
  }
})

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "open-home") {
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const existing = tabs.find(isNewTab)
    if (existing && existing.id !== undefined) {
      await chrome.tabs.update(existing.id, { active: true })
      if (existing.windowId !== undefined && chrome.windows) {
        await chrome.windows.update(existing.windowId, { focused: true })
      }
    } else {
      await chrome.tabs.create({ url: "chrome://newtab" })
    }
  }
})
