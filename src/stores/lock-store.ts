import { create } from "zustand"

const LOCK_STORAGE_KEY = "bbb_locked_folders_v1"

interface PersistedLock {
  bookmarkFolders: string[]
  starFolders: string[]
}

function sanitizeArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item === "string" && item && !seen.has(item)) {
      seen.add(item)
      out.push(item)
    }
  }
  return out
}

function readLocal(): PersistedLock {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY)
    if (!raw) return { bookmarkFolders: [], starFolders: [] }
    const parsed = JSON.parse(raw) as Partial<PersistedLock>
    return {
      bookmarkFolders: sanitizeArray(parsed.bookmarkFolders),
      starFolders: sanitizeArray(parsed.starFolders),
    }
  } catch {
    return { bookmarkFolders: [], starFolders: [] }
  }
}

function writeLocal(data: PersistedLock): void {
  try {
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore
  }
}

async function persistLock(data: PersistedLock): Promise<void> {
  writeLocal(data)
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    try {
      await chrome.storage.sync.set({ [LOCK_STORAGE_KEY]: data })
    } catch {
      // ignore quota or transient sync errors
    }
  }
}

interface LockState {
  lockedBookmarkFolders: string[]
  lockedStarFolders: string[]
  /** 仅存当前标签页内存：临时点开查看的已上锁分组，刷新后自动恢复隐藏 */
  revealedBookmarkFolders: string[]
  revealedStarFolders: string[]
  hydrate: () => Promise<void>
  toggleBookmarkFolderLock: (folderId: string) => Promise<void>
  toggleStarFolderLock: (folderName: string) => Promise<void>
  toggleRevealBookmarkFolder: (folderId: string) => void
  toggleRevealStarFolder: (folderName: string) => void
  renameStarFolderLock: (oldName: string, newName: string) => Promise<void>
  removeStarFolderLock: (folderName: string) => Promise<void>
  removeBookmarkFolderLock: (folderId: string) => Promise<void>
}

const initial = readLocal()
let listenerAttached = false

export const useLockStore = create<LockState>((set, get) => ({
  lockedBookmarkFolders: initial.bookmarkFolders,
  lockedStarFolders: initial.starFolders,
  revealedBookmarkFolders: [],
  revealedStarFolders: [],

  hydrate: async () => {
    if (
      !listenerAttached &&
      typeof chrome !== "undefined" &&
      chrome.storage?.onChanged
    ) {
      listenerAttached = true
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync" || !changes[LOCK_STORAGE_KEY]) return
        const remote = changes[LOCK_STORAGE_KEY].newValue as
          | Partial<PersistedLock>
          | undefined
        const next: PersistedLock = {
          bookmarkFolders: sanitizeArray(remote?.bookmarkFolders),
          starFolders: sanitizeArray(remote?.starFolders),
        }
        writeLocal(next)
        set({
          lockedBookmarkFolders: next.bookmarkFolders,
          lockedStarFolders: next.starFolders,
        })
      })
    }

    if (typeof chrome !== "undefined" && chrome.storage?.sync) {
      try {
        const res = await chrome.storage.sync.get(LOCK_STORAGE_KEY)
        const remote = res[LOCK_STORAGE_KEY] as
          | Partial<PersistedLock>
          | undefined
        if (remote) {
          const next: PersistedLock = {
            bookmarkFolders: sanitizeArray(remote.bookmarkFolders),
            starFolders: sanitizeArray(remote.starFolders),
          }
          writeLocal(next)
          set({
            lockedBookmarkFolders: next.bookmarkFolders,
            lockedStarFolders: next.starFolders,
          })
        }
      } catch {
        // ignore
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
    await persistLock({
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
      revealedStarFolders: s.revealedStarFolders.filter(
        (n) => n !== folderName
      ),
    }))
    await persistLock({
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

  renameStarFolderLock: async (oldName: string, newName: string) => {
    const clean = newName.trim()
    if (!clean || oldName === clean) return
    const cur = get().lockedStarFolders
    if (!cur.includes(oldName)) return
    const nextStar = sanitizeArray(
      cur.map((n) => (n === oldName ? clean : n))
    )
    set((s) => ({
      lockedStarFolders: nextStar,
      revealedStarFolders: sanitizeArray(
        s.revealedStarFolders.map((n) => (n === oldName ? clean : n))
      ),
    }))
    await persistLock({
      bookmarkFolders: get().lockedBookmarkFolders,
      starFolders: nextStar,
    })
  },

  removeStarFolderLock: async (folderName: string) => {
    const cur = get().lockedStarFolders
    if (!cur.includes(folderName)) return
    const nextStar = cur.filter((n) => n !== folderName)
    set((s) => ({
      lockedStarFolders: nextStar,
      revealedStarFolders: s.revealedStarFolders.filter(
        (n) => n !== folderName
      ),
    }))
    await persistLock({
      bookmarkFolders: get().lockedBookmarkFolders,
      starFolders: nextStar,
    })
  },

  removeBookmarkFolderLock: async (folderId: string) => {
    const cur = get().lockedBookmarkFolders
    if (!cur.includes(folderId)) return
    const nextBookmark = cur.filter((id) => id !== folderId)
    set((s) => ({
      lockedBookmarkFolders: nextBookmark,
      revealedBookmarkFolders: s.revealedBookmarkFolders.filter(
        (id) => id !== folderId
      ),
    }))
    await persistLock({
      bookmarkFolders: nextBookmark,
      starFolders: get().lockedStarFolders,
    })
  },
}))
