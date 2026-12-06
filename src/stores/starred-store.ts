import { create } from "zustand"
import { extractHostFast } from "@/lib/utils"
import { useLockStore } from "@/stores/lock-store"

export interface StarredItem {
  id: string
  title: string
  url: string
  folder?: string
  note?: string
  createdAt: number
}

const ITEMS_KEY = "bbb_starred_items_v1"
const OVERFLOW_COUNT_KEY = "bbb_starred_overflow_v1"
const FOLDERS_KEY = "bbb_starred_folders_v1"
const LOCAL_MIRROR_KEY = "bbb_starred_mirror_v1"
const MAX_SYNC_CHUNK_BYTES = 7000

const urlNormalizeCache = new Map<string, string>()

export function normalizeStarUrl(raw: string): string {
  const cached = urlNormalizeCache.get(raw)
  if (cached !== undefined) return cached

  const trimmed = raw.trim()
  if (!trimmed) return ""

  let normalized = trimmed
  try {
    const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`
    normalized = new URL(withProtocol).toString()
  } catch {
    normalized = trimmed
  }

  if (urlNormalizeCache.size > 4000) {
    urlNormalizeCache.clear()
  }
  urlNormalizeCache.set(raw, normalized)
  return normalized
}

export function inferStarFolder(rawUrl: string): string {
  const norm = normalizeStarUrl(rawUrl)
  if (norm.toLowerCase().startsWith("chrome://")) return "Chrome"
  const host = extractHostFast(norm)
  if (!host) return "未分类"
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
}

export function getEffectiveStarFolder(item: StarredItem): string {
  const custom = item.folder?.trim()
  return custom || inferStarFolder(item.url)
}

function buildStarredUrlSet(items: readonly StarredItem[]): Set<string> {
  const set = new Set<string>()
  for (let i = 0; i < items.length; i++) {
    const norm = normalizeStarUrl(items[i]!.url)
    if (norm) set.add(norm)
  }
  return set
}

function hasChromeSyncStorage(): boolean {
  return (
    typeof chrome !== "undefined" &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.sync)
  )
}

function hasChromeLocalStorage(): boolean {
  return (
    typeof chrome !== "undefined" &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.local)
  )
}

function readLocalMirror(): { items: StarredItem[]; customFolders: string[] } {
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

function writeLocalMirror(items?: StarredItem[], customFolders?: string[]): void {
  try {
    if (items !== undefined) {
      localStorage.setItem(ITEMS_KEY, JSON.stringify(items))
    }
    if (customFolders !== undefined) {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(customFolders))
    }
  } catch {
    // ignore
  }
}

function splitIntoSyncChunks(items: StarredItem[]): StarredItem[][] {
  if (items.length === 0) return [[]]
  const encoder = new TextEncoder()
  const chunks: StarredItem[][] = []
  let current: StarredItem[] = []
  let currentBytes = 2 // "[]"

  for (const item of items) {
    const itemBytes = encoder.encode(JSON.stringify(item)).length + 1
    if (current.length > 0 && currentBytes + itemBytes > MAX_SYNC_CHUNK_BYTES) {
      chunks.push(current)
      current = [item]
      currentBytes = 2 + itemBytes
    } else {
      current.push(item)
      currentBytes += itemBytes
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

const LOCAL_RECOVERY_DONE_KEY = "bbb_local_recovery_done_v1"

async function readRemoteStorage(): Promise<{
  items: StarredItem[]
  customFolders: string[]
}> {
  const lsMirror = readLocalMirror()
  if (!hasChromeSyncStorage()) {
    return lsMirror
  }

  try {
    const meta = await chrome.storage.sync.get([
      ITEMS_KEY,
      OVERFLOW_COUNT_KEY,
      FOLDERS_KEY,
    ])
    const firstChunk = Array.isArray(meta[ITEMS_KEY])
      ? (meta[ITEMS_KEY] as StarredItem[])
      : []
    const overflowCount =
      typeof meta[OVERFLOW_COUNT_KEY] === "number" &&
      meta[OVERFLOW_COUNT_KEY] > 0
        ? meta[OVERFLOW_COUNT_KEY]
        : 0
    let customFolders = Array.isArray(meta[FOLDERS_KEY])
      ? (meta[FOLDERS_KEY] as string[])
      : []

    let allItems = firstChunk
    if (overflowCount > 0) {
      const extraKeys = Array.from(
        { length: overflowCount },
        (_, i) => `${ITEMS_KEY}__${i + 1}`
      )
      const extraRes = await chrome.storage.sync.get(extraKeys)
      allItems = [...firstChunk]
      for (const k of extraKeys) {
        if (Array.isArray(extraRes[k])) {
          allItems.push(...(extraRes[k] as StarredItem[]))
        }
      }
    }

    // 1. 若 sync 为空，优先从 chrome.storage.local 镜像兜底恢复并回写
    if (allItems.length === 0 && hasChromeLocalStorage()) {
      const localRes = await chrome.storage.local.get(LOCAL_MIRROR_KEY)
      const localMirror = localRes[LOCAL_MIRROR_KEY] as
        | { items?: StarredItem[]; customFolders?: string[] }
        | undefined
      if (Array.isArray(localMirror?.items) && localMirror.items.length > 0) {
        allItems = localMirror.items
        if (
          customFolders.length === 0 &&
          Array.isArray(localMirror.customFolders)
        ) {
          customFolders = localMirror.customFolders
        }
      }
    }

    // 2. 若 sync 与 storage.local 均为空，但当前域 localStorage 有非空镜像，绝不用空数组覆盖，反向自愈回写
    if (allItems.length === 0 && lsMirror.items.length > 0) {
      allItems = lsMirror.items
      if (customFolders.length === 0 && lsMirror.customFolders.length > 0) {
        customFolders = lsMirror.customFolders
      }
      void writeItems(allItems)
      if (customFolders.length > 0) void writeFolders(customFolders)
    }

    // 3. 若三层均为空，检查本地打包目录是否存在一次性离线恢复快照（如切换扩展固定 key 后的自动迁移）
    if (allItems.length === 0) {
      let recoveryChecked = false
      try {
        recoveryChecked = localStorage.getItem(LOCAL_RECOVERY_DONE_KEY) === "1"
      } catch {
        // ignore
      }
      if (!recoveryChecked) {
        try {
          const resp = await fetch("/local-recovery.json", {
            cache: "no-store",
          })
          if (resp.ok) {
            const data = (await resp.json()) as {
              items?: StarredItem[]
              customFolders?: string[]
            }
            if (Array.isArray(data.items) && data.items.length > 0) {
              allItems = data.items
              if (Array.isArray(data.customFolders)) {
                customFolders = data.customFolders
              }
              try {
                localStorage.setItem(LOCAL_RECOVERY_DONE_KEY, "1")
              } catch {
                // ignore
              }
              await Promise.all([
                writeItems(allItems),
                ...(customFolders.length > 0
                  ? [writeFolders(customFolders)]
                  : []),
              ])
            }
          }
        } catch {
          // ignore if no local recovery snapshot exists
        }
      }
    }

    if (customFolders.length === 0 && lsMirror.customFolders.length > 0) {
      customFolders = lsMirror.customFolders
    }

    writeLocalMirror(allItems, customFolders)
    return { items: allItems, customFolders }
  } catch {
    return lsMirror
  }
}

async function writeItems(items: StarredItem[]): Promise<void> {
  writeLocalMirror(items, undefined)
  if (hasChromeLocalStorage()) {
    void chrome.storage.local
      .set({ [LOCAL_MIRROR_KEY]: { items, updatedAt: Date.now() } })
      .catch(() => {})
  }
  if (!hasChromeSyncStorage()) return

  try {
    const prevMeta = await chrome.storage.sync.get(OVERFLOW_COUNT_KEY)
    const prevOverflow =
      typeof prevMeta[OVERFLOW_COUNT_KEY] === "number"
        ? prevMeta[OVERFLOW_COUNT_KEY]
        : 0

    const chunks = splitIntoSyncChunks(items)
    const overflowCount = Math.max(0, chunks.length - 1)
    const payload: Record<string, unknown> = {
      [ITEMS_KEY]: chunks[0] ?? [],
      [OVERFLOW_COUNT_KEY]: overflowCount,
    }
    for (let i = 1; i < chunks.length; i++) {
      payload[`${ITEMS_KEY}__${i}`] = chunks[i]
    }
    await chrome.storage.sync.set(payload)

    if (prevOverflow > overflowCount) {
      const staleKeys: string[] = []
      for (let i = overflowCount + 1; i <= prevOverflow; i++) {
        staleKeys.push(`${ITEMS_KEY}__${i}`)
      }
      if (staleKeys.length > 0) {
        await chrome.storage.sync.remove(staleKeys)
      }
    }
  } catch {
    // 超过 sync 100KB 总上限时已由 localStorage + chrome.storage.local 无损承接
  }
}

async function writeFolders(customFolders: string[]): Promise<void> {
  writeLocalMirror(undefined, customFolders)
  if (!hasChromeSyncStorage()) return
  try {
    await chrome.storage.sync.set({ [FOLDERS_KEY]: customFolders })
  } catch {
    // ignore
  }
}

interface StarredState {
  items: StarredItem[]
  starredUrlSet: ReadonlySet<string>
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
  addStarsBatch: (
    entries: Array<{ title: string; url: string }>,
    folder: string
  ) => Promise<number>
  updateStar: (
    id: string,
    changes: { title?: string; url?: string; folder?: string; note?: string }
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

const initialMirror = readLocalMirror()
let listenerRegistered = false
let syncReloadTimer: ReturnType<typeof setTimeout> | null = null

export const useStarredStore = create<StarredState>((set, get) => {
  const applyItems = (items: StarredItem[], extra?: Partial<StarredState>) => {
    set({
      items,
      starredUrlSet: buildStarredUrlSet(items),
      hydrated: true,
      ...extra,
    })
  }

  return {
    items: initialMirror.items,
    starredUrlSet: buildStarredUrlSet(initialMirror.items),
    customFolders: initialMirror.customFolders,
    hydrated: initialMirror.items.length > 0 || !hasChromeSyncStorage(),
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
          const hasItemChange = Object.keys(changes).some(
            (k) =>
              k === ITEMS_KEY ||
              k === OVERFLOW_COUNT_KEY ||
              k.startsWith(`${ITEMS_KEY}__`)
          )
          const hasFolderChange = Boolean(changes[FOLDERS_KEY])
          if (!hasItemChange && !hasFolderChange) return

          if (syncReloadTimer !== null) clearTimeout(syncReloadTimer)
          syncReloadTimer = setTimeout(async () => {
            syncReloadTimer = null
            const { items, customFolders } = await readRemoteStorage()
            applyItems(items, { customFolders })
          }, 40)
        })
      }
      const { items, customFolders } = await readRemoteStorage()
      applyItems(items, { customFolders })
    },

    isStarred: (url: string) => {
      const target = normalizeStarUrl(url)
      if (!target) return false
      return get().starredUrlSet.has(target)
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
        cleanFolder &&
        cleanFolder !== "未分类" &&
        !curFolders.includes(cleanFolder)
      const nextFolders = needAddFolder
        ? [...curFolders, cleanFolder]
        : curFolders
      applyItems(next, { customFolders: nextFolders })
      await Promise.all([
        writeItems(next),
        ...(needAddFolder ? [writeFolders(nextFolders)] : []),
      ])
    },

    addStarsBatch: async (entries, folder) => {
      const cleanFolder = folder.trim() || "未分类"
      const current = get().items
      const existingByUrl = new Map<string, StarredItem>()
      for (let i = 0; i < current.length; i++) {
        const it = current[i]!
        const norm = normalizeStarUrl(it.url)
        if (norm) existingByUrl.set(norm, it)
      }

      const seenBatch = new Set<string>()
      const created: StarredItem[] = []
      const now = Date.now()
      for (let i = 0; i < entries.length; i++) {
        const raw = entries[i]!
        const normalized = normalizeStarUrl(raw.url)
        if (!normalized || seenBatch.has(normalized)) continue
        seenBatch.add(normalized)
        const existing = existingByUrl.get(normalized)
        if (existing) {
          existingByUrl.set(normalized, {
            ...existing,
            folder: cleanFolder === "未分类" ? undefined : cleanFolder,
          })
        } else {
          created.push({
            id:
              typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `${now}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            title: raw.title.trim() || normalized,
            url: normalized,
            folder: cleanFolder === "未分类" ? undefined : cleanFolder,
            createdAt: now - i,
          })
        }
      }

      const updatedExisting = current.map((it) => {
        const norm = normalizeStarUrl(it.url)
        return (norm && existingByUrl.get(norm)) || it
      })
      const next = [...created, ...updatedExisting]
      const curFolders = get().customFolders
      const needAddFolder =
        cleanFolder !== "未分类" && !curFolders.includes(cleanFolder)
      const nextFolders = needAddFolder
        ? [...curFolders, cleanFolder]
        : curFolders

      applyItems(next, { customFolders: nextFolders })
      await Promise.all([
        writeItems(next),
        ...(needAddFolder ? [writeFolders(nextFolders)] : []),
      ])
      return seenBatch.size
    },

    updateStar: async (id, changes) => {
      const cleanFolder =
        changes.folder !== undefined ? changes.folder.trim() || undefined : undefined
      const next = get().items.map((item) => {
        if (item.id !== id) return item
        const nextUrl =
          changes.url !== undefined
            ? normalizeStarUrl(changes.url) || item.url
            : item.url
        return {
          ...item,
          url: nextUrl,
          ...(changes.title !== undefined
            ? { title: changes.title.trim() || item.title }
            : {}),
          ...(changes.folder !== undefined ? { folder: cleanFolder } : {}),
          ...(changes.note !== undefined
            ? { note: changes.note.trim() || undefined }
            : {}),
        }
      })
      const curFolders = get().customFolders
      const needAddFolder =
        cleanFolder &&
        cleanFolder !== "未分类" &&
        !curFolders.includes(cleanFolder)
      const nextFolders = needAddFolder
        ? [...curFolders, cleanFolder]
        : curFolders

      applyItems(next, { customFolders: nextFolders })
      await Promise.all([
        writeItems(next),
        ...(needAddFolder ? [writeFolders(nextFolders)] : []),
      ])
    },

    removeStar: async (idOrUrl: string) => {
      const normalized = normalizeStarUrl(idOrUrl)
      const next = get().items.filter(
        (item) =>
          item.id !== idOrUrl && normalizeStarUrl(item.url) !== normalized
      )
      applyItems(next)
      await writeItems(next)
    },

    moveStar: async (
      itemId,
      targetFolder,
      targetItemId,
      position = "before"
    ) => {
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

      applyItems(next)
      await writeItems(next)
    },

    toggleStar: async ({ title, url, folder }) => {
      if (get().isStarred(url)) {
        await get().removeStar(url)
        return false
      }
      await get().addStar({
        title,
        url,
        folder: folder ?? inferStarFolder(url),
      })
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
      applyItems(nextItems, { customFolders: nextFolders })
      await Promise.all([
        writeFolders(nextFolders),
        writeItems(nextItems),
        useLockStore.getState().renameStarFolderLock(oldName, clean),
      ])
    },

    deleteFolder: async (name: string) => {
      const nextFolders = get().customFolders.filter((f) => f !== name)
      const nextItems = get().items.map((item) =>
        item.folder === name ? { ...item, folder: undefined } : item
      )
      applyItems(nextItems, { customFolders: nextFolders })
      await Promise.all([
        writeFolders(nextFolders),
        writeItems(nextItems),
        useLockStore.getState().removeStarFolderLock(name),
      ])
    },

    importData: async ({
      items: incomingItems = [],
      customFolders: incomingFolders = [],
    }) => {
      const existing = get().items
      const existingUrls = new Set(get().starredUrlSet)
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
          title:
            (typeof raw.title === "string" && raw.title.trim()) || normalized,
          url: normalized,
          folder:
            typeof raw.folder === "string" && raw.folder.trim()
              ? raw.folder.trim()
              : undefined,
          note:
            typeof raw.note === "string" && raw.note.trim()
              ? raw.note.trim()
              : undefined,
          createdAt:
            typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
        })
      }
      const nextItems = [...toAdd, ...existing]
      const nextFolders = Array.from(
        new Set([
          ...get().customFolders,
          ...incomingFolders.filter(
            (f): f is string => typeof f === "string" && Boolean(f.trim())
          ),
        ])
      )
      applyItems(nextItems, { customFolders: nextFolders })
      await Promise.all([writeItems(nextItems), writeFolders(nextFolders)])
      return toAdd.length
    },
  }
})
