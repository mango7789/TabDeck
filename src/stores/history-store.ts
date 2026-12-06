import { create } from "zustand"
import { cleanPageTitle } from "@/lib/clean-title"
import { getSiteLabelFromHost } from "@/lib/site-meta"
import { extractHostFast } from "@/lib/utils"

export interface HistoryRecord {
  id: string
  title: string
  url: string
  host: string
  siteLabel: string
  visitCount: number
  lastVisitTime: number
  /**
   * 仅多次访问（visitCount > 1）的条目按需挂载精确访问毫秒时间戳（从新到旧排序）；
   * 单次访问条目保持 undefined，直接复用 lastVisitTime，节省数万个 TypedArray 对象头开销
   */
  visitTimes?: Float64Array
}

interface HistoryState {
  entries: HistoryRecord[]
  loading: boolean
  fullLoaded: boolean
  visitsHydrated: boolean
  ensureLoaded: () => void
  ensureVisitsHydrated: () => void
  deleteEntryUrl: (url: string) => Promise<void>
  deleteEntryUrls: (urls: string[]) => Promise<void>
}

function isTrackableHistoryUrl(url?: string): url is string {
  if (!url) return false
  if (url.startsWith("chrome-extension://")) return false
  if (url.startsWith("chrome://newtab")) return false
  return true
}

function toBaseRecord(h: chrome.history.HistoryItem): HistoryRecord | null {
  if (!isTrackableHistoryUrl(h.url)) return null
  const host = extractHostFast(h.url)
  return {
    id: h.id,
    title: cleanPageTitle(h.title || h.url),
    url: h.url,
    host: host || h.url,
    siteLabel: getSiteLabelFromHost(host),
    visitCount: Math.max(1, h.visitCount ?? 1),
    lastVisitTime: h.lastVisitTime ?? 0,
  }
}

function normalizeSync(raw: chrome.history.HistoryItem[]): HistoryRecord[] {
  const out: HistoryRecord[] = []
  for (let i = 0; i < raw.length; i++) {
    const rec = toBaseRecord(raw[i]!)
    if (rec) out.push(rec)
  }
  return out
}

async function normalizeChunked(
  raw: chrome.history.HistoryItem[]
): Promise<HistoryRecord[]> {
  const CHUNK = 2500
  if (raw.length <= CHUNK) return normalizeSync(raw)

  const out: HistoryRecord[] = []
  for (let start = 0; start < raw.length; start += CHUNK) {
    const end = Math.min(raw.length, start + CHUNK)
    for (let i = start; i < end; i++) {
      const rec = toBaseRecord(raw[i]!)
      if (rec) out.push(rec)
    }
    if (end < raw.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }
  return out
}

function waitUntilVisibleAndIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || !document.hidden) {
      setTimeout(resolve, 0)
      return
    }
    const onVis = () => {
      if (!document.hidden) {
        document.removeEventListener("visibilitychange", onVis)
        setTimeout(resolve, 0)
      }
    }
    document.addEventListener("visibilitychange", onVis)
  })
}

async function hydrateExactVisitTimes(
  getLatestEntries: () => HistoryRecord[],
  onProgress: (updated: HistoryRecord[], done: boolean) => void
): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.history?.getVisits) {
    onProgress(getLatestEntries(), true)
    return
  }

  const snapshot = getLatestEntries()
  const targetUrls: string[] = []
  for (let i = 0; i < snapshot.length; i++) {
    const r = snapshot[i]!
    if (
      r.visitCount > 1 &&
      !r.visitTimes &&
      (r.url.startsWith("http://") || r.url.startsWith("https://"))
    ) {
      targetUrls.push(r.url)
    }
  }
  if (targetUrls.length === 0) {
    onProgress(snapshot, true)
    return
  }

  const hydratedMap = new Map<
    string,
    { lastVisitTime: number; visitTimes: Float64Array }
  >()
  const BATCH_SIZE = 80
  let firstBatchFlushed = false

  const applyHydratedToLatest = (): HistoryRecord[] => {
    const current = getLatestEntries()
    if (hydratedMap.size === 0) return current
    return current.map((rec) => {
      const hit = hydratedMap.get(rec.url)
      if (!hit) return rec
      return {
        ...rec,
        lastVisitTime: Math.max(rec.lastVisitTime, hit.lastVisitTime),
        visitTimes: hit.visitTimes,
      }
    })
  }

  for (let start = 0; start < targetUrls.length; start += BATCH_SIZE) {
    // 若用户已切走标签页，暂停后台 IPC 批量查询，待回到前台再继续
    if (typeof document !== "undefined" && document.hidden) {
      await waitUntilVisibleAndIdle()
    }

    const slice = targetUrls.slice(start, start + BATCH_SIZE)
    await Promise.all(
      slice.map(async (url) => {
        try {
          const visits = await chrome.history.getVisits({ url })
          if (!visits || visits.length === 0) return
          const temp: number[] = []
          for (let j = 0; j < visits.length; j++) {
            const vt = visits[j]!.visitTime
            if (vt && vt > 0) temp.push(vt)
          }
          if (temp.length === 0) return
          temp.sort((a, b) => b - a)
          const exact = new Float64Array(temp)
          hydratedMap.set(url, {
            lastVisitTime: exact[0] ?? 0,
            visitTimes: exact,
          })
        } catch {
          // ignore
        }
      })
    )

    if (!firstBatchFlushed && start + BATCH_SIZE < targetUrls.length) {
      firstBatchFlushed = true
      onProgress(applyHydratedToLatest(), false)
    }

    if (start + BATCH_SIZE < targetUrls.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }

  onProgress(applyHydratedToLatest(), true)
}

let loadStarted = false
let visitsHydrationStarted = false
let visitsHydrationPendingAfterFull = false
let listenersAttached = false
let pendingVisitedWhileHidden: chrome.history.HistoryItem[] = []
let pendingRemovedAllWhileHidden = false
const pendingRemovedUrlsWhileHidden = new Set<string>()

export const useHistoryStore = create<HistoryState>((set, get) => {
  const applyVisitedBatch = (items: chrome.history.HistoryItem[]) => {
    if (items.length === 0) return
    set((s) => {
      const byUrl = new Map<string, HistoryRecord>()
      for (let i = 0; i < s.entries.length; i++) {
        const e = s.entries[i]!
        byUrl.set(e.url, e)
      }
      for (let i = 0; i < items.length; i++) {
        const raw = items[i]!
        const base = toBaseRecord(raw)
        if (!base) continue
        const prev = byUrl.get(base.url)
        if (prev) {
          const nowTs = raw.lastVisitTime ?? Date.now()
          const prevSlice = prev.visitTimes
          if (prevSlice && prevSlice.length > 0) {
            const nextTimes = new Float64Array(prevSlice.length + 1)
            nextTimes[0] = nowTs
            nextTimes.set(prevSlice, 1)
            base.visitTimes = nextTimes
          } else if (prev.lastVisitTime > 0) {
            base.visitTimes = new Float64Array([nowTs, prev.lastVisitTime])
          }
          base.visitCount = Math.max(base.visitCount, prev.visitCount + 1)
        }
        byUrl.set(base.url, base)
      }
      const merged = Array.from(byUrl.values())
      merged.sort((a, b) => b.lastVisitTime - a.lastVisitTime)
      return { entries: merged }
    })
  }

  const flushHiddenChanges = () => {
    if (pendingRemovedAllWhileHidden) {
      pendingRemovedAllWhileHidden = false
      pendingRemovedUrlsWhileHidden.clear()
      pendingVisitedWhileHidden = []
      set({ entries: [] })
      return
    }
    if (pendingRemovedUrlsWhileHidden.size > 0) {
      const drop = new Set(pendingRemovedUrlsWhileHidden)
      pendingRemovedUrlsWhileHidden.clear()
      set((s) => ({
        entries: s.entries.filter((e) => !drop.has(e.url)),
      }))
    }
    if (pendingVisitedWhileHidden.length > 0) {
      const batch = pendingVisitedWhileHidden
      pendingVisitedWhileHidden = []
      applyVisitedBatch(batch)
    }
  }

  const startVisitsHydrationNow = () => {
    if (visitsHydrationStarted) return
    visitsHydrationStarted = true
    void hydrateExactVisitTimes(
      () => get().entries,
      (updated, done) => {
        set({ entries: updated, visitsHydrated: done })
      }
    )
  }

  return {
    entries: [],
    loading: true,
    fullLoaded: false,
    visitsHydrated: false,

    ensureLoaded: () => {
      if (loadStarted) return
      loadStarted = true

      if (typeof chrome === "undefined" || !chrome.history) {
        set({ loading: false, fullLoaded: true, visitsHydrated: true })
        return
      }

      if (!listenersAttached) {
        listenersAttached = true
        chrome.history.onVisited?.addListener((item) => {
          if (typeof document !== "undefined" && document.hidden) {
            pendingVisitedWhileHidden.push(item)
            return
          }
          applyVisitedBatch([item])
        })
        chrome.history.onVisitRemoved?.addListener((removed) => {
          if (typeof document !== "undefined" && document.hidden) {
            if (removed.allHistory) {
              pendingRemovedAllWhileHidden = true
              pendingVisitedWhileHidden = []
            } else if (removed.urls) {
              for (const u of removed.urls) pendingRemovedUrlsWhileHidden.add(u)
            }
            return
          }
          if (removed.allHistory) {
            set({ entries: [] })
            return
          }
          if (removed.urls && removed.urls.length > 0) {
            const dropSet = new Set(removed.urls)
            set((s) => {
              const next = s.entries.filter((e) => !dropSet.has(e.url))
              return next.length === s.entries.length ? s : { entries: next }
            })
          }
        })
        if (typeof document !== "undefined") {
          document.addEventListener("visibilitychange", () => {
            if (!document.hidden) {
              flushHiddenChanges()
            }
          })
        }
      }

      void (async () => {
        try {
          const firstBatch = await chrome.history.search({
            text: "",
            startTime: 0,
            maxResults: 120,
          })
          const initialRecords = normalizeSync(firstBatch)
          const isAllDone = firstBatch.length < 120
          set({
            entries: initialRecords,
            loading: false,
            fullLoaded: isAllDone,
          })

          if (isAllDone) {
            if (visitsHydrationPendingAfterFull) {
              startVisitsHydrationNow()
            }
            return
          }

          setTimeout(async () => {
            try {
              const full = await chrome.history.search({
                text: "",
                startTime: 0,
                maxResults: 100000,
              })
              const parsed = await normalizeChunked(full)
              set({
                entries: parsed,
                loading: false,
                fullLoaded: true,
              })
              if (visitsHydrationPendingAfterFull) {
                startVisitsHydrationNow()
              }
            } catch {
              set({ fullLoaded: true })
            }
          }, 60)
        } catch {
          set({ loading: false, fullLoaded: true })
        }
      })()
    },

    ensureVisitsHydrated: () => {
      get().ensureLoaded()
      if (get().fullLoaded) {
        startVisitsHydrationNow()
      } else {
        visitsHydrationPendingAfterFull = true
      }
    },

    deleteEntryUrl: async (url: string) => {
      set((s) => ({
        entries: s.entries.filter((item) => item.url !== url),
      }))
      if (typeof chrome !== "undefined" && chrome.history) {
        await chrome.history.deleteUrl({ url })
      }
    },

    deleteEntryUrls: async (urls: string[]) => {
      if (urls.length === 0) return
      const uniqueUrls = Array.from(new Set(urls))
      const dropSet = new Set(uniqueUrls)
      set((s) => {
        const next = s.entries.filter((item) => !dropSet.has(item.url))
        return next.length === s.entries.length ? s : { entries: next }
      })
      if (typeof chrome === "undefined" || !chrome.history) return
      const CHUNK = 50
      for (let i = 0; i < uniqueUrls.length; i += CHUNK) {
        const slice = uniqueUrls.slice(i, i + CHUNK)
        await Promise.all(
          slice.map((url) => chrome.history.deleteUrl({ url }).catch(() => {}))
        )
      }
    },
  }
})
