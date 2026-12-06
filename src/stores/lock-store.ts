import { create } from "zustand"

const LOCK_STORAGE_KEY = "bbb_locked_folders_v1"

interface PersistedLock {
  bookmarkFolders: string[]
  starFolders: string[]
}

function readLocal(): PersistedLock {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY)
    if (!raw) return { bookmarkFolders: [], starFolders: [] }
    const parsed = JSON.parse(raw) as Partial<PersistedLock>
    return {
      bookmarkFolders: Array.isArray(parsed.bookmarkFolders)
        ? parsed.bookmarkFolders
        : [],
      starFolders: Array.isArray(parsed.starFolders) ? parsed.starFolders : [],
    }
  } catch {
    return { bookmarkFolders: [], starFolders: [] }
  }
}

async function writeLock(data: PersistedLock): Promise<void> {
  try {
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore
  }
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    await chrome.storage.sync.set({ [LOCK_STORAGE_KEY]: data })
  }
}

interface LockState {
  lockedBookmarkFolders: string[]
  lockedStarFolders: string[]
  /** 仅存内存：当前新标签页内临时点开查看的已上锁卡片，刷新后自动恢复隐藏 */
  revealedBookmarkFolders: string[]
  revealedStarFolders: string[]
  hydrate: () => Promise<void>
  toggleBookmarkFolderLock: (folderId: string) => Promise<void>
  toggleStarFolderLock: (folderName: string) => Promise<void>
  toggleRevealBookmarkFolder: (folderId: string) => void
  toggleRevealStarFolder: (folderName: string) => void
}

const initial = readLocal()

export const useLockStore = create<LockState>((set, get) => ({
  lockedBookmarkFolders: initial.bookmarkFolders,
  lockedStarFolders: initial.starFolders,
  revealedBookmarkFolders: [],
  revealedStarFolders: [],

  hydrate: async () => {
    if (typeof chrome !== "undefined" && chrome.storage?.sync) {
      const res = await chrome.storage.sync.get(LOCK_STORAGE_KEY)
      const remote = res[LOCK_STORAGE_KEY] as Partial<PersistedLock> | undefined
      if (remote) {
        const next: PersistedLock = {
          bookmarkFolders: Array.isArray(remote.bookmarkFolders)
            ? remote.bookmarkFolders
            : [],
          starFolders: Array.isArray(remote.starFolders)
            ? remote.starFolders
            : [],
        }
        set({
          lockedBookmarkFolders: next.bookmarkFolders,
          lockedStarFolders: next.starFolders,
        })
        try {
          localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(next))
        } catch {
          // ignore
        }
      }
    }
  },

  toggleBookmarkFolderLock: async (folderId: string) => {
    const cur = get().lockedBookmarkFolders
    const isLocked = cur.includes(folderId)
    const nextBookmark = isLocked
      ? cur.filter((id) => id !== folderId)
      : [...cur, folderId]
    set((s) => ({
      lockedBookmarkFolders: nextBookmark,
      revealedBookmarkFolders: s.revealedBookmarkFolders.filter(
        (id) => id !== folderId
      ),
    }))
    await writeLock({
      bookmarkFolders: nextBookmark,
      starFolders: get().lockedStarFolders,
    })
  },

  toggleStarFolderLock: async (folderName: string) => {
    const cur = get().lockedStarFolders
    const isLocked = cur.includes(folderName)
    const nextStar = isLocked
      ? cur.filter((n) => n !== folderName)
      : [...cur, folderName]
    set((s) => ({
      lockedStarFolders: nextStar,
      revealedStarFolders: s.revealedStarFolders.filter((n) => n !== folderName),
    }))
    await writeLock({
      bookmarkFolders: get().lockedBookmarkFolders,
      starFolders: nextStar,
    })
  },

  toggleRevealBookmarkFolder: (folderId: string) =>
    set((s) => ({
      revealedBookmarkFolders: s.revealedBookmarkFolders.includes(folderId)
        ? s.revealedBookmarkFolders.filter((id) => id !== folderId)
        : [...s.revealedBookmarkFolders, folderId],
    })),

  toggleRevealStarFolder: (folderName: string) =>
    set((s) => ({
      revealedStarFolders: s.revealedStarFolders.includes(folderName)
        ? s.revealedStarFolders.filter((n) => n !== folderName)
        : [...s.revealedStarFolders, folderName],
    })),
}))
