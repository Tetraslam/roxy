import { useSyncExternalStore } from "react"

export const PANES = ["lab", "papers", "source"] as const
export type Pane = (typeof PANES)[number]

export type Route = {
  unitId: string | null
  pane: Pane | null
  /** which file, paper or widget the pane is showing */
  item: string | null
  line: number | null
}

const subs = new Set<() => void>()
let current = parse()

function parse(): Route {
  const { pathname, search } = window.location
  const params = new URLSearchParams(search)
  const m = pathname.match(/^\/u\/([^/]+)\/([^/]+)\/?$/)
  // `/?unit=track/slug` is what older `roxy app <unit>` builds open.
  const legacy = params.get("unit")
  const unitId = m ? `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}` : legacy
  const paneRaw = params.get("pane")
  const itemRaw = params.get("item")
  // Legacy `?pane=widgets&item=foo` routes cleanly into `source` on `widgets/foo`.
  const pane: Pane | null =
    paneRaw === "widgets" ? "source" : PANES.includes(paneRaw as Pane) ? (paneRaw as Pane) : null
  const item =
    paneRaw === "widgets" && itemRaw && !itemRaw.startsWith("widgets/") ? `widgets/${itemRaw}` : itemRaw
  const line = Number(params.get("line"))
  return {
    unitId: unitId || null,
    pane,
    item,
    line: Number.isFinite(line) && line > 0 ? line : null,
  }
}

function href(r: Route): string {
  if (!r.unitId) return "/"
  const params = new URLSearchParams()
  if (r.pane) params.set("pane", r.pane)
  if (r.pane && r.item) params.set("item", r.item)
  if (r.pane && r.line) params.set("line", String(r.line))
  const qs = params.toString()
  return `/u/${r.unitId}${qs ? `?${qs}` : ""}`
}

function emit() {
  current = parse()
  for (const s of subs) s()
}
window.addEventListener("popstate", emit)

export function getRoute(): Route {
  return current
}

export function hrefFor(patch: Partial<Route>): string {
  return href({ unitId: null, pane: null, item: null, line: null, ...patch })
}

/** Move to another unit or the frontier. Adds a history entry. */
export function go(unitId: string | null, pane: Pane | null = null) {
  const next = href({ unitId, pane, item: null, line: null })
  if (next === window.location.pathname + window.location.search) return
  window.history.pushState(null, "", next)
  emit()
}

/** Change the companion pane in place. The back button means "leave the unit". */
export function setPane(pane: Pane | null, item: string | null = null, line: number | null = null) {
  window.history.replaceState(null, "", href({ unitId: current.unitId, pane, item, line }))
  emit()
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => current,
  )
}
