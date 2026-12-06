import { create } from "zustand"
import { useLockStore } from "@/stores/lock-store"

export interface SimpleBookmark {
  id: string
  title: string
  url: string
}

export interface SimpleFolder {
  id: string
  title: string
  bookmarks: SimpleBookmark[]
}

interface BookmarkSnapshot {
  folders: SimpleFolder[]
  looseBookmarks: SimpleBookmark[]
}

interface ChromeBookmarksState {
  folders: SimpleFolder[]
  looseBookmarks: SimpleBookmark[]
  loading: boolean
  hydrate: () => Promise<void>
  createBookmark: (
    parentId: string,
    title: string,
    url: string
  ) => Promise<void>
  createFolder: (title: string) => Promise<void>
  updateNode: (
    id: string,
    changes: { title?: string; url?: string }
  ) => Promise<void>
  removeNode: (id: string, isFolder: boolean) => Promise<void>
  moveBookmark: (
    bookmarkId: string,
    targetFolderId: string,
    targetBookmarkId?: string,
    position?: "before" | "after"
  ) => Promise<void>
}

const BOOKMARK_BAR_ID = "1"
const BOOKMARKS_CACHE_KEY = "bbb_bookmarks_cache_v1"

function hasChromeBookmarks(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.bookmarks)
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  return /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
}

function readCachedBookmarks(): {
  snapshot: BookmarkSnapshot
  hasCache: boolean
} {
  try {
    const raw = localStorage.getItem(BOOKMARKS_CACHE_KEY)
    if (!raw) {
      return {
        snapshot: { folders: [], looseBookmarks: [] },
        hasCache: false,
      }
    }
    const parsed = JSON.parse(raw) as Partial<BookmarkSnapshot>
    if (
      Array.isArray(parsed.folders) &&
      Array.isArray(parsed.looseBookmarks)
    ) {
      return {
        snapshot: {
          folders: parsed.folders,
          looseBookmarks: parsed.looseBookmarks,
        },
        hasCache: true,
      }
    }
  } catch {
    // ignore
  }
  return {
    snapshot: { folders: [], looseBookmarks: [] },
    hasCache: false,
  }
}

function collectBookmarks(
  node: chrome.bookmarks.BookmarkTreeNode
): SimpleBookmark[] {
  const out: SimpleBookmark[] = []
  for (const child of node.children ?? []) {
    if (child.url) {
      out.push({
        id: child.id,
        title: child.title || child.url,
        url: child.url,
      })
    } else if (child.children) {
      out.push(...collectBookmarks(child))
    }
  }
  return out
}

async function readBookmarkBar(): Promise<BookmarkSnapshot> {
  if (!hasChromeBookmarks()) {
    return { folders: [], looseBookmarks: [] }
  }
  const [bar] = await chrome.bookmarks.getSubTree(BOOKMARK_BAR_ID)
  const folders: SimpleFolder[] = []
  const looseBookmarks: SimpleBookmark[] = []

  for (const child of bar?.children ?? []) {
    if (child.url) {
      looseBookmarks.push({
        id: child.id,
        title: child.title || child.url,
        url: child.url,
      })
    } else {
      folders.push({
        id: child.id,
        title: child.title || "未命名",
        bookmarks: collectBookmarks(child),
      })
    }
  }
  return { folders, looseBookmarks }
}

const initialCache = readCachedBookmarks()
let lastSerialized = initialCache.hasCache
  ? JSON.stringify(initialCache.snapshot)
  : ""
let listenersAttached = false
let refreshTimer: ReturnType<typeof setTimeout> | null = null
let dirtyWhileHidden = false

export const useChromeBookmarksStore = create<ChromeBookmarksState>((set) => {
  const refresh = async () => {
    const next = await readBookmarkBar()
    const serialized = JSON.stringify(next)
    if (serialized === lastSerialized) {
      set((s) => (s.loading ? { loading: false } : s))
      return
    }
    lastSerialized = serialized
    try {
      localStorage.setItem(BOOKMARKS_CACHE_KEY, serialized)
    } catch {
      // ignore
    }
    set({
      folders: next.folders,
      looseBookmarks: next.looseBookmarks,
      loading: false,
    })
  }

  const scheduleRefresh = () => {
    if (typeof document !== "undefined" && document.hidden) {
      dirtyWhileHidden = true
      return
    }
    if (refreshTimer !== null) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void refresh()
    }, 32)
  }

  return {
    folders: initialCache.snapshot.folders,
    looseBookmarks: initialCache.snapshot.looseBookmarks,
    loading: !initialCache.hasCache && hasChromeBookmarks(),

    hydrate: async () => {
      if (!listenersAttached && hasChromeBookmarks()) {
        listenersAttached = true
        chrome.bookmarks.onCreated.addListener(scheduleRefresh)
        chrome.bookmarks.onRemoved.addListener(scheduleRefresh)
        chrome.bookmarks.onChanged.addListener(scheduleRefresh)
        chrome.bookmarks.onMoved.addListener(scheduleRefresh)
        chrome.bookmarks.onChildrenReordered?.addListener(scheduleRefresh)
        if (typeof document !== "undefined") {
          document.addEventListener("visibilitychange", () => {
            if (!document.hidden && dirtyWhileHidden) {
              dirtyWhileHidden = false
              void refresh()
            }
          })
        }
      }
      await refresh()
    },

    createBookmark: async (parentId, title, url) => {
      if (!hasChromeBookmarks()) return
      const cleanUrl = normalizeUrl(url)
      if (!cleanUrl) return
      await chrome.bookmarks.create({
        parentId,
        title: title.trim() || cleanUrl,
        url: cleanUrl,
      })
      await refresh()
    },

    createFolder: async (title) => {
      if (!hasChromeBookmarks()) return
      const cleanTitle = title.trim()
      if (!cleanTitle) return
      await chrome.bookmarks.create({
        parentId: BOOKMARK_BAR_ID,
        title: cleanTitle,
      })
      await refresh()
    },

    updateNode: async (id, changes) => {
      if (!hasChromeBookmarks()) return
      const next: { title?: string; url?: string } = {}
      if (changes.title !== undefined) next.title = changes.title.trim()
      if (changes.url !== undefined) next.url = normalizeUrl(changes.url)
      await chrome.bookmarks.update(id, next)
      await refresh()
    },

    removeNode: async (id, isFolder) => {
      if (!hasChromeBookmarks()) return
      if (isFolder) {
        await chrome.bookmarks.removeTree(id)
        void useLockStore.getState().removeBookmarkFolderLock(id)
      } else {
        await chrome.bookmarks.remove(id)
      }
      await refresh()
    },

    moveBookmark: async (
      bookmarkId,
      targetFolderId,
      targetBookmarkId,
      position = "before"
    ) => {
      if (!hasChromeBookmarks()) return
      if (bookmarkId === targetBookmarkId) return

      const [movingNode] = await chrome.bookmarks.get(bookmarkId)
      if (!movingNode) return

      const siblings = await chrome.bookmarks.getChildren(targetFolderId)
      let desiredIndex = siblings.length

      if (targetBookmarkId) {
        const targetIdx = siblings.findIndex((c) => c.id === targetBookmarkId)
        if (targetIdx !== -1) {
          desiredIndex = position === "after" ? targetIdx + 1 : targetIdx
        }
      }

      if (
        movingNode.parentId === targetFolderId &&
        movingNode.index !== undefined &&
        movingNode.index < desiredIndex
      ) {
        desiredIndex = Math.max(0, desiredIndex - 1)
      }

      await chrome.bookmarks.move(bookmarkId, {
        parentId: targetFolderId,
        index: desiredIndex,
      })
      await refresh()
    },
  }
})
