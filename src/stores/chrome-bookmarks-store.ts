import { create } from "zustand"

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

interface ChromeBookmarksState {
  folders: SimpleFolder[]
  looseBookmarks: SimpleBookmark[]
  loading: boolean
  hydrate: () => Promise<void>
  createBookmark: (parentId: string, title: string, url: string) => Promise<void>
  createFolder: (title: string) => Promise<void>
  updateNode: (id: string, changes: { title?: string; url?: string }) => Promise<void>
  removeNode: (id: string, isFolder: boolean) => Promise<void>
  moveBookmark: (
    bookmarkId: string,
    targetFolderId: string,
    targetBookmarkId?: string,
    position?: "before" | "after"
  ) => Promise<void>
}

const BOOKMARK_BAR_ID = "1"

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

function collectBookmarks(node: chrome.bookmarks.BookmarkTreeNode): SimpleBookmark[] {
  const out: SimpleBookmark[] = []
  for (const child of node.children ?? []) {
    if (child.url) {
      out.push({ id: child.id, title: child.title || child.url, url: child.url })
    } else if (child.children) {
      out.push(...collectBookmarks(child))
    }
  }
  return out
}

async function readBookmarkBar(): Promise<{
  folders: SimpleFolder[]
  looseBookmarks: SimpleBookmark[]
}> {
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

let listenersAttached = false

export const useChromeBookmarksStore = create<ChromeBookmarksState>((set) => {
  const refresh = async () => {
    const { folders, looseBookmarks } = await readBookmarkBar()
    set({ folders, looseBookmarks, loading: false })
  }

  return {
    folders: [],
    looseBookmarks: [],
    loading: true,

    hydrate: async () => {
      if (!listenersAttached && hasChromeBookmarks()) {
        listenersAttached = true
        const onMutate = () => {
          void refresh()
        }
        chrome.bookmarks.onCreated.addListener(onMutate)
        chrome.bookmarks.onRemoved.addListener(onMutate)
        chrome.bookmarks.onChanged.addListener(onMutate)
        chrome.bookmarks.onMoved.addListener(onMutate)
        chrome.bookmarks.onChildrenReordered?.addListener(onMutate)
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

      // Chrome's bookmarks.move counts target index before removing when moving
      // downwards within the same parent folder.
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
