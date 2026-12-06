import { create } from "zustand"

export interface StarredItem {
  id: string
  title: string
  url: string
  folder?: string
  note?: string
  createdAt: number
}

const ITEMS_KEY = "bbb_starred_items_v1"
const FOLDERS_KEY = "bbb_starred_folders_v1"

export function normalizeStarUrl(raw: string): string {
  const trimmed = raw.trim()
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

/**
 * 只对几个核心高频站点做自动归类；其余一律归入「未分类」，
 * 由用户自行新建文件夹或手动归类，避免自动冒出一堆零散域名文件夹。
 */
export function inferStarFolder(rawUrl: string): string {
  try {
    const host = new URL(normalizeStarUrl(rawUrl)).hostname
      .toLowerCase()
      .replace(/^www\./, "")

    if (host.endsWith("feishu.cn") || host.endsWith("larksuite.com")) {
      return "飞书"
    }
    if (host === "github.com" || host.endsWith(".github.com")) {
      return "GitHub"
    }
    if (
      host.endsWith("overleaf.com") ||
      host === "arxiv.org" ||
      host.endsWith(".arxiv.org") ||
      host.endsWith("openreview.net")
    ) {
      return "论文"
    }
    if (host === "kaggle.com" || host.endsWith(".kaggle.com")) {
      return "Kaggle"
    }
    return "未分类"
  } catch {
    return "未分类"
  }
}

export function getEffectiveStarFolder(item: StarredItem): string {
  const custom = item.folder?.trim()
  return custom || inferStarFolder(item.url)
}

function hasChromeSyncStorage(): boolean {
  return (
    typeof chrome !== "undefined" &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.sync)
  )
}

async function readStorage(): Promise<{
  items: StarredItem[]
  customFolders: string[]
}> {
  if (hasChromeSyncStorage()) {
    const res = await chrome.storage.sync.get([ITEMS_KEY, FOLDERS_KEY])
    return {
      items: Array.isArray(res[ITEMS_KEY]) ? (res[ITEMS_KEY] as StarredItem[]) : [],
      customFolders: Array.isArray(res[FOLDERS_KEY])
        ? (res[FOLDERS_KEY] as string[])
        : [],
    }
  }
  try {
    const rawItems = localStorage.getItem(ITEMS_KEY)
    const rawFolders = localStorage.getItem(FOLDERS_KEY)
    return {
      items: rawItems ? (JSON.parse(rawItems) as StarredItem[]) : [],
      customFolders: rawFolders ? (JSON.parse(rawFolders) as string[]) : [],
    }
  } catch {
    return { items: [], customFolders: [] }
  }
}

async function writeItems(items: StarredItem[]): Promise<void> {
  if (hasChromeSyncStorage()) {
    await chrome.storage.sync.set({ [ITEMS_KEY]: items })
    return
  }
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items))
  } catch {
    // ignore
  }
}

async function writeFolders(customFolders: string[]): Promise<void> {
  if (hasChromeSyncStorage()) {
    await chrome.storage.sync.set({ [FOLDERS_KEY]: customFolders })
    return
  }
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(customFolders))
  } catch {
    // ignore
  }
}

interface StarredState {
  items: StarredItem[]
  customFolders: string[]
  hydrated: boolean
  pendingStar: { title: string; url: string } | null
  hydrate: () => Promise<void>
  isStarred: (url: string) => boolean
  requestStar: (input: { title: string; url: string }) => void
  closePendingStar: () => void
  addStar: (input: {
    title: string
    url: string
    folder?: string
    note?: string
  }) => Promise<void>
  updateStar: (
    id: string,
    changes: { title?: string; folder?: string; note?: string }
  ) => Promise<void>
  removeStar: (idOrUrl: string) => Promise<void>
  moveStar: (
    itemId: string,
    targetFolder: string,
    targetItemId?: string,
    position?: "before" | "after"
  ) => Promise<void>
  toggleStar: (input: {
    title: string
    url: string
    folder?: string
  }) => Promise<boolean>
  addFolder: (name: string) => Promise<void>
  renameFolder: (oldName: string, newName: string) => Promise<void>
  deleteFolder: (name: string) => Promise<void>
  importData: (payload: {
    items?: StarredItem[]
    customFolders?: string[]
  }) => Promise<number>
}

let listenerRegistered = false

export const useStarredStore = create<StarredState>((set, get) => ({
  items: [],
  customFolders: [],
  hydrated: false,
  pendingStar: null,

  requestStar: (input) => set({ pendingStar: input }),
  closePendingStar: () => set({ pendingStar: null }),

  hydrate: async () => {
    if (
      !listenerRegistered &&
      hasChromeSyncStorage() &&
      chrome.storage.onChanged
    ) {
      listenerRegistered = true
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "sync") return
        if (changes[ITEMS_KEY]) {
          const next = changes[ITEMS_KEY].newValue
          set({
            items: Array.isArray(next) ? (next as StarredItem[]) : [],
            hydrated: true,
          })
        }
        if (changes[FOLDERS_KEY]) {
          const next = changes[FOLDERS_KEY].newValue
          set({
            customFolders: Array.isArray(next) ? (next as string[]) : [],
            hydrated: true,
          })
        }
      })
    }
    const { items, customFolders } = await readStorage()
    set({ items, customFolders, hydrated: true })
  },

  isStarred: (url: string) => {
    const target = normalizeStarUrl(url)
    if (!target) return false
    return get().items.some((item) => normalizeStarUrl(item.url) === target)
  },

  addStar: async ({ title, url, folder, note }) => {
    const normalized = normalizeStarUrl(url)
    if (!normalized) return
    const cleanTitle = title.trim() || normalized
    const cleanFolder = folder?.trim() || undefined
    const cleanNote = note?.trim() || undefined
    const existing = get().items.filter(
      (item) => normalizeStarUrl(item.url) !== normalized
    )
    const nextItem: StarredItem = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: cleanTitle,
      url: normalized,
      folder: cleanFolder,
      note: cleanNote,
      createdAt: Date.now(),
    }
    const next = [nextItem, ...existing]
    const curFolders = get().customFolders
    const needAddFolder =
      cleanFolder && cleanFolder !== "未分类" && !curFolders.includes(cleanFolder)
    const nextFolders = needAddFolder ? [...curFolders, cleanFolder] : curFolders
    set({ items: next, customFolders: nextFolders, hydrated: true })
    await Promise.all([
      writeItems(next),
      ...(needAddFolder ? [writeFolders(nextFolders)] : []),
    ])
  },

  updateStar: async (id, changes) => {
    const next = get().items.map((item) => {
      if (item.id !== id) return item
      return {
        ...item,
        ...(changes.title !== undefined
          ? { title: changes.title.trim() || item.title }
          : {}),
        ...(changes.folder !== undefined
          ? { folder: changes.folder.trim() || undefined }
          : {}),
        ...(changes.note !== undefined
          ? { note: changes.note.trim() || undefined }
          : {}),
      }
    })
    set({ items: next, hydrated: true })
    await writeItems(next)
  },

  removeStar: async (idOrUrl: string) => {
    const normalized = normalizeStarUrl(idOrUrl)
    const next = get().items.filter(
      (item) => item.id !== idOrUrl && normalizeStarUrl(item.url) !== normalized
    )
    set({ items: next, hydrated: true })
    await writeItems(next)
  },

  moveStar: async (itemId, targetFolder, targetItemId, position = "before") => {
    if (itemId === targetItemId) return
    const current = get().items
    const moving = current.find((item) => item.id === itemId)
    if (!moving) return

    const updated: StarredItem = {
      ...moving,
      folder: targetFolder,
    }
    const rest = current.filter((item) => item.id !== itemId)

    let next: StarredItem[]
    if (targetItemId) {
      const targetIdx = rest.findIndex((item) => item.id === targetItemId)
      if (targetIdx !== -1) {
        const insertAt = position === "after" ? targetIdx + 1 : targetIdx
        next = [...rest.slice(0, insertAt), updated, ...rest.slice(insertAt)]
      } else {
        next = [...rest, updated]
      }
    } else {
      next = [...rest, updated]
    }

    set({ items: next, hydrated: true })
    await writeItems(next)
  },

  toggleStar: async ({ title, url, folder }) => {
    if (get().isStarred(url)) {
      await get().removeStar(url)
      return false
    }
    await get().addStar({ title, url, folder })
    return true
  },

  addFolder: async (name: string) => {
    const clean = name.trim()
    if (!clean) return
    const current = get().customFolders
    if (current.includes(clean)) return
    const next = [...current, clean]
    set({ customFolders: next })
    await writeFolders(next)
  },

  renameFolder: async (oldName: string, newName: string) => {
    const clean = newName.trim()
    if (!clean || clean === oldName) return
    const replaced = get().customFolders.map((f) =>
      f === oldName ? clean : f
    )
    if (!replaced.includes(clean)) replaced.push(clean)
    const nextFolders = Array.from(new Set(replaced))
    const nextItems = get().items.map((item) =>
      getEffectiveStarFolder(item) === oldName
        ? { ...item, folder: clean }
        : item
    )
    set({ customFolders: nextFolders, items: nextItems })
    await Promise.all([writeFolders(nextFolders), writeItems(nextItems)])
  },

  deleteFolder: async (name: string) => {
    const nextFolders = get().customFolders.filter((f) => f !== name)
    const nextItems = get().items.map((item) =>
      item.folder === name ? { ...item, folder: undefined } : item
    )
    set({ customFolders: nextFolders, items: nextItems })
    await Promise.all([writeFolders(nextFolders), writeItems(nextItems)])
  },

  importData: async ({ items: incomingItems = [], customFolders: incomingFolders = [] }) => {
    const existing = get().items
    const existingUrls = new Set(existing.map((i) => normalizeStarUrl(i.url)))
    const toAdd: StarredItem[] = []
    for (const raw of incomingItems) {
      if (!raw || typeof raw.url !== "string") continue
      const normalized = normalizeStarUrl(raw.url)
      if (!normalized || existingUrls.has(normalized)) continue
      existingUrls.add(normalized)
      toAdd.push({
        id:
          typeof raw.id === "string" && raw.id
            ? raw.id
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: (typeof raw.title === "string" && raw.title.trim()) || normalized,
        url: normalized,
        folder: typeof raw.folder === "string" && raw.folder.trim() ? raw.folder.trim() : undefined,
        note: typeof raw.note === "string" && raw.note.trim() ? raw.note.trim() : undefined,
        createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
      })
    }
    const nextItems = [...toAdd, ...existing]
    const nextFolders = Array.from(
      new Set([
        ...get().customFolders,
        ...incomingFolders.filter((f): f is string => typeof f === "string" && Boolean(f.trim())),
      ])
    )
    set({ items: nextItems, customFolders: nextFolders, hydrated: true })
    await Promise.all([writeItems(nextItems), writeFolders(nextFolders)])
    return toAdd.length
  },
}))
