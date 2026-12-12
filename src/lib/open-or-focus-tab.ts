import type * as React from "react"
import {
  canonicalizeOpenUrl,
  getOpenSiteEntryKey,
  useOpenTabsStore,
} from "@/stores/open-tabs-store"
import { normalizeStarUrl } from "@/stores/starred-store"

function isStandardHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://")
}

/**
 * 智能打开链接：
 * 1. 对 chrome://、edge://、file:// 等浏览器受限协议，拦截默认无效的 <a> 跳转，改用 chrome.tabs API 原生打开。
 * 2. 当 preferExistingTab 为 true 时且未按修饰键，若目标页面已打开则直接跳转激活对应标签页。
 */
export function openSmartLink(
  e: React.MouseEvent<HTMLAnchorElement>,
  rawUrl: string,
  options?: { preferExistingTab?: boolean; matchSiteEntry?: boolean }
): void {
  const trimmed = rawUrl.trim()
  if (!trimmed) return

  const hasChromeTabs =
    typeof chrome !== "undefined" && Boolean(chrome.tabs)
  const isHttp = isStandardHttpUrl(trimmed)
  const hasModifier =
    e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey

  if (!hasChromeTabs) return

  // 若启用「已打开页面直达」且为普通左键点击，优先查找并激活已有标签页（同时支持 http 与 chrome://）
  if (options?.preferExistingTab && !hasModifier) {
    const targetExact = normalizeStarUrl(trimmed).replace(/\/+$/, "")
    const targetCanonical = canonicalizeOpenUrl(trimmed)
    const targetSiteEntryKey = options?.matchSiteEntry
      ? getOpenSiteEntryKey(trimmed)
      : ""
    const openTabs = useOpenTabsStore.getState().tabs

    const matched =
      openTabs.find(
        (t) => normalizeStarUrl(t.url).replace(/\/+$/, "") === targetExact
      ) ??
      openTabs.find((t) => canonicalizeOpenUrl(t.url) === targetCanonical) ??
      (targetSiteEntryKey
        ? openTabs.find((t) => t.siteEntryKey === targetSiteEntryKey)
        : undefined)

    if (matched) {
      e.preventDefault()
      const { id, windowId } = matched
      void chrome.tabs
        .update(id, { active: true })
        .then(() => {
          if (chrome.windows) {
            return chrome.windows.update(windowId, { focused: true })
          }
          return undefined
        })
        .catch(() => {
          void chrome.tabs.create({ url: trimmed })
        })
      return
    }
  }

  // 非 http/https 协议（如 chrome://extensions、chrome://settings 等）浏览器禁止 <a> 导航，必须走 chrome.tabs.create
  if (!isHttp) {
    e.preventDefault()
    void chrome.tabs.create({
      url: trimmed,
      active: !e.metaKey && !e.ctrlKey,
    })
  }
}
