// A small stale-while-revalidate cache. Screens render whatever they had last
// and swap when fresh data lands, so nothing flashes and nothing moves.
import { useEffect, useSyncExternalStore } from "react"

type Entry<T = unknown> = {
  data?: T
  error?: Error
  promise?: Promise<void>
  fetcher?: () => Promise<T>
  /** changed on disk while nobody was looking; refetch on next use */
  stale?: boolean
  subs: Set<() => void>
  version: number
}

const cache = new Map<string, Entry>()

function entry<T>(key: string): Entry<T> {
  let e = cache.get(key)
  if (!e) {
    e = { subs: new Set(), version: 0 }
    cache.set(key, e)
  }
  return e as Entry<T>
}

function notify(e: Entry) {
  e.version++
  for (const s of e.subs) s()
}

function run<T>(key: string, fetcher: () => Promise<T>): Promise<void> {
  const e = entry<T>(key)
  e.fetcher = fetcher
  if (e.promise) return e.promise
  e.promise = fetcher()
    .then((data) => {
      e.data = data
      e.error = undefined
      e.stale = false
    })
    .catch((err: unknown) => {
      e.error = err instanceof Error ? err : new Error(String(err))
    })
    .finally(() => {
      e.promise = undefined
      notify(e)
    })
  return e.promise
}

export function prefetch<T>(key: string, fetcher: () => Promise<T>) {
  const e = entry<T>(key)
  if ((e.data === undefined || e.stale) && !e.promise) void run(key, fetcher)
}

/** Refetch every live key that starts with `prefix`; mark the idle ones stale. */
export function invalidate(prefix: string) {
  for (const [key, e] of cache) {
    if (!key.startsWith(prefix)) continue
    if (e.subs.size > 0 && e.fetcher) void run(key, e.fetcher)
    else e.stale = true
  }
}

export function setData<T>(key: string, data: T) {
  const e = entry<T>(key)
  e.data = data
  e.error = undefined
  notify(e)
}

export function useQuery<T>(key: string | null, fetcher: () => Promise<T>) {
  const e = key ? entry<T>(key) : null
  useSyncExternalStore(
    (cb) => {
      e?.subs.add(cb)
      return () => e?.subs.delete(cb)
    },
    () => e?.version ?? 0,
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key identifies the fetcher
  useEffect(() => {
    if (key && e && (e.data === undefined || e.stale) && !e.promise) void run(key, fetcher)
    else if (key && e) e.fetcher = fetcher
  }, [key])
  return { data: e?.data, error: e?.error, loading: !!e && e.data === undefined && !e.error }
}

export const keys = {
  frontier: "frontier",
  unit: (id: string) => `unit:${id}`,
  doc: (id: string) => `doc:${id}`,
  widget: (id: string, name: string) => `widget:${id}:${name}`,
}

// Live file-watcher events from roxyd. OpenCode edits a file, the page follows.
let stream: EventSource | null = null
let opened = false

function onEvent(ev: MessageEvent) {
  let msg: { type?: string; unit_id?: string | null }
  try {
    msg = JSON.parse(ev.data)
  } catch {
    return
  }
  if (msg.type === "context_updated") return
  invalidate(keys.frontier)
  if (msg.unit_id) {
    invalidate(keys.unit(msg.unit_id))
    if (msg.type === "workspace_changed") {
      invalidate(keys.doc(msg.unit_id))
      invalidate(`widget:${msg.unit_id}:`)
    }
  } else {
    // lib/roxy.typ or frontier.toml changed: every document may have.
    invalidate("unit:")
    invalidate("doc:")
  }
}

function openStream() {
  if (stream) return
  stream = new EventSource("/api/events")
  stream.onmessage = onEvent
  stream.onopen = () => {
    // Coming back after a gap (roxyd restarted, the page was hidden): anything may have changed.
    if (opened) invalidate("")
    opened = true
  }
}

let wired = false
export function connectEvents() {
  openStream()
  if (wired) return
  wired = true
  // A hidden page must not sit on a connection: browsers allow six per host,
  // and a held stream starves the next page's requests.
  window.addEventListener("pagehide", () => {
    stream?.close()
    stream = null
  })
  window.addEventListener("pageshow", (ev) => {
    if (ev.persisted) openStream()
  })
}
