import { useEffect, useMemo, useRef, useState } from "react"
import { api, type Edge, type Frontier, MASTERY, type Mastery, type UnitSummary } from "../lib/api"
import { useKeys } from "../lib/keys"
import { getPref } from "../lib/prefs"
import { keys, prefetch } from "../lib/query"
import { go, hrefFor } from "../lib/router"
import { flipTheme } from "../ui/actions"
import { Kbd, MasteryMark } from "../ui/bits"
import { palette } from "../ui/paletteStore"

const ROW = 60

function warm(id: string) {
  prefetch(keys.unit(id), () => api.unit(id))
  prefetch(keys.doc(id), () => api.doc(id))
}

function loadCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem("roxy.collapsedTracks")
    if (raw) return new Set(JSON.parse(raw) as string[])
  } catch {
    // ignore storage errors
  }
  return new Set()
}

/** The contents page: active frontier strip, domain shelves, collapsible tracks with prerequisite rails. */
export function FrontierView({
  frontier,
  error,
}: {
  frontier: Frontier | undefined
  error: Error | undefined
}) {
  const [query, setQuery] = useState("")
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<Mastery | "all">("all")
  const [collapsed, setCollapsed] = useState<Set<string>>(loadCollapsed)
  const [hits, setHits] = useState<Set<string> | null>(null)
  const [cursor, setCursor] = useState<string | null>(() => getPref("last"))
  const search = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    document.title = "roxy"
  }, [])

  const toggleTrack = (trackId: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(trackId)) next.delete(trackId)
      else next.add(trackId)
      try {
        localStorage.setItem("roxy.collapsedTracks", JSON.stringify([...next]))
      } catch {
        // ignore
      }
      return next
    })
  }

  // Full-text matches from roxyd join the instant title matches.
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setHits(null)
      return
    }
    let live = true
    const id = window.setTimeout(() => {
      api
        .searchIds(q)
        .then((ids) => live && setHits(new Set(ids)))
        .catch(() => live && setHits(null))
    }, 140)
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [query])

  const groups = useMemo(() => {
    const seen = new Set<string>()
    for (const t of frontier?.tracks ?? []) {
      if (t.group?.trim()) seen.add(t.group.trim())
    }
    return [...seen]
  }, [frontier])

  const trackById = useMemo(() => {
    const m = new Map<
      string,
      typeof frontier extends undefined ? never : NonNullable<typeof frontier>["tracks"][number]
    >()
    for (const t of frontier?.tracks ?? []) m.set(t.id, t)
    return m
  }, [frontier])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const units = frontier?.units ?? []
    return units.filter((u) => {
      if (groupFilter !== "all") {
        const g = trackById.get(u.track)?.group?.trim() ?? ""
        if (g !== groupFilter) return false
      }
      if (statusFilter !== "all" && u.status !== statusFilter) return false
      if (!q) return true
      return (
        hits?.has(u.id) || `${u.title} ${u.subtitle} ${u.id} ${u.tags.join(" ")}`.toLowerCase().includes(q)
      )
    })
  }, [frontier, query, hits, groupFilter, statusFilter, trackById])

  const activeUnits = useMemo(
    () => (frontier?.units ?? []).filter((u) => u.status === "reading" || u.status === "exercised"),
    [frontier],
  )
  const showActiveStrip =
    !query.trim() && groupFilter === "all" && statusFilter === "all" && activeUnits.length > 0

  // Keyboard cursor walks visible (non-collapsed) rows
  const navigableIds = useMemo(() => {
    const out: string[] = []
    for (const track of frontier?.tracks ?? []) {
      if (!query.trim() && collapsed.has(track.id)) continue
      for (const u of visible) {
        if (u.track === track.id) out.push(u.id)
      }
    }
    return out
  }, [frontier, visible, collapsed, query])

  const at = cursor ? navigableIds.indexOf(cursor) : -1
  const current = at >= 0 ? navigableIds[at] : (navigableIds[0] ?? null)

  useEffect(() => {
    if (current) warm(current)
  }, [current])

  const move = (by: number) => {
    if (navigableIds.length === 0) return
    const i = Math.min(navigableIds.length - 1, Math.max(0, Math.max(at, 0) + by))
    setCursor(navigableIds[i])
    document.getElementById(`row-${navigableIds[i]}`)?.scrollIntoView({ block: "nearest" })
  }

  useKeys({
    j: () => move(1),
    k: () => move(-1),
    ArrowDown: () => move(1),
    ArrowUp: () => move(-1),
    Enter: () => current && go(current),
    e: () => current && go(current, "source"),
    l: () => current && go(current, "lab"),
    "/": () => search.current?.focus(),
    t: flipTheme,
    "?": () => palette.open(),
  })

  if (error && !frontier) {
    return (
      <main className="frontier">
        <p className="frontier-msg is-bad">roxyd isn't answering. {error.message}</p>
      </main>
    )
  }
  if (!frontier) return <main className="frontier" />

  const counts = MASTERY.filter((s) => frontier.counts[s]).map((s) => `${frontier.counts[s]} ${s}`)

  return (
    <main className="frontier">
      <header className="frontier-head">
        <h1>roxy</h1>
        <p className="frontier-where">
          {frontier.workspace.replace(/^\/home\/[^/]+/, "~")}
          {counts.length > 0 && <span> · {counts.join(" · ")}</span>}
        </p>
        <div className="frontier-search">
          <input
            ref={search}
            className="field"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("")
                e.currentTarget.blur()
              } else if (e.key === "Enter" && current) go(current)
              else if (e.key === "ArrowDown") {
                e.preventDefault()
                move(1)
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                move(-1)
              }
            }}
            placeholder="search titles and notes"
            aria-label="search units"
            spellCheck={false}
          />
          <Kbd>/</Kbd>
        </div>
      </header>

      {/* Domain shelves + mastery filters (scales cleanly from 3 tracks to 30) */}
      {(groups.length > 1 || frontier.units.length > 4) && (
        <div className="frontier-filters">
          {groups.length > 1 && (
            <div className="shelf-bar" role="tablist" aria-label="domains">
              <button
                type="button"
                role="tab"
                aria-selected={groupFilter === "all"}
                onClick={() => setGroupFilter("all")}
              >
                all
              </button>
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={groupFilter === g}
                  onClick={() => setGroupFilter(g)}
                >
                  {g}
                </button>
              ))}
            </div>
          )}
          <div className="status-bar">
            {(["all", ...MASTERY] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active frontier strip: resume what you're actively grinding without scrolling past other fields */}
      {showActiveStrip && (
        <section className="active-strip">
          <p className="strip-label">in progress</p>
          <div className="active-grid">
            {activeUnits.map((u) => {
              const failing = u.checks_total - u.checks_passed
              return (
                <a
                  key={u.id}
                  className="active-card"
                  href={hrefFor({ unitId: u.id })}
                  onPointerEnter={() => warm(u.id)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey) return
                    e.preventDefault()
                    go(u.id)
                  }}
                >
                  <span className="active-track">{trackById.get(u.track)?.title ?? u.track}</span>
                  <span className="active-title">{u.title}</span>
                  <span className="active-meta">
                    <MasteryMark status={u.status} />
                    <span>{u.status}</span>
                    {u.checks_total > 0 && (
                      <span className={failing > 0 ? "is-bad" : undefined}>
                        · {failing > 0 ? `${failing} of ${u.checks_total} failing` : `${u.checks_total} pass`}
                      </span>
                    )}
                  </span>
                </a>
              )
            })}
          </div>
        </section>
      )}

      {frontier.units.length === 0 && (
        <p className="frontier-msg">
          no units yet. a unit is a folder at units/&lt;track&gt;/&lt;slug&gt;/ with a unit.toml and a
          notes.typ, and opencode's roxy skill knows how to write one.
        </p>
      )}
      {frontier.units.length > 0 && visible.length === 0 && (
        <p className="frontier-msg">nothing matches the current filter.</p>
      )}

      {frontier.tracks.map((track) => {
        const units = visible.filter((u) => u.track === track.id)
        if (units.length === 0) return null
        const allInTrack = frontier.units.filter((u) => u.track === track.id)
        const proven = allInTrack.filter((u) => u.status === "proven").length
        const isClosed = !query.trim() && collapsed.has(track.id)
        return (
          <section key={track.id} className="track" data-closed={isClosed || undefined}>
            <header>
              <button
                type="button"
                className="track-toggle"
                onClick={() => toggleTrack(track.id)}
                aria-expanded={!isClosed}
              >
                <span className="track-chev">{isClosed ? "▸" : "▾"}</span>
                <h2>{track.title}</h2>
                {track.group && <span className="track-group">{track.group}</span>}
                <span className="track-prog num">
                  {proven}/{allInTrack.length} proven
                </span>
              </button>
              {!isClosed && track.description && <p>{track.description}</p>}
            </header>
            {!isClosed && (
              <div className="track-body">
                <Rails units={units} edges={frontier.edges} />
                <ol>
                  {units.map((u) => (
                    <UnitRow
                      key={u.id}
                      unit={u}
                      frontier={frontier}
                      here={u.id === current}
                      onHover={() => warm(u.id)}
                    />
                  ))}
                </ol>
              </div>
            )}
          </section>
        )
      })}
    </main>
  )
}

type RowProps = { unit: UnitSummary; frontier: Frontier; here: boolean; onHover: () => void }

function UnitRow({ unit: u, frontier, here, onHover }: RowProps) {
  const title = (id: string) => frontier.units.find((x) => x.id === id)?.title ?? id
  // Prerequisites inside the track are drawn as rails; the rest are named.
  const outside = u.missing_prereqs.filter((p) => frontier.units.find((x) => x.id === p)?.track !== u.track)
  const sub = outside.length > 0 ? `needs ${outside.map(title).join(", ")}` : u.subtitle
  const failing = u.checks_total - u.checks_passed
  return (
    <li>
      <a
        id={`row-${u.id}`}
        className="unit-row"
        href={hrefFor({ unitId: u.id })}
        aria-current={here ? "true" : undefined}
        onPointerEnter={onHover}
        onFocus={onHover}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey) return
          e.preventDefault()
          go(u.id)
        }}
      >
        <MasteryMark status={u.status} />
        <span className="unit-row-text">
          <span className="unit-row-title">{u.title}</span>
          <span className="unit-row-sub">{sub}</span>
        </span>
        <span className="unit-row-meta">
          {u.checks_total > 0 && (
            <span className={failing > 0 ? "is-bad" : undefined}>
              {failing > 0 ? `${failing} of ${u.checks_total} failing` : `${u.checks_total} checks pass`}
            </span>
          )}
          {u.has_lab && u.checks_total === 0 && <span>checks not run</span>}
          <span className="unit-row-status">{u.status}</span>
        </span>
      </a>
    </li>
  )
}

/** Prerequisite edges inside a track, drawn like the graph beside a commit log. */
function Rails({ units, edges }: { units: UnitSummary[]; edges: Edge[] }) {
  const row = new Map(units.map((u, i) => [u.id, i]))
  const local = edges
    .filter((e) => row.has(e.from) && row.has(e.to))
    .map((e) => {
      const a = row.get(e.from) as number
      const b = row.get(e.to) as number
      return { ...e, top: Math.min(a, b), bottom: Math.max(a, b), lane: 0 }
    })
    .sort((p, q) => p.bottom - p.top - (q.bottom - q.top))
  for (const [i, e] of local.entries()) {
    const taken = new Set(
      local
        .slice(0, i)
        .filter((o) => o.top < e.bottom && e.top < o.bottom)
        .map((o) => o.lane),
    )
    while (taken.has(e.lane)) e.lane++
  }
  if (local.length === 0) return null
  const lanes = Math.max(...local.map((e) => e.lane)) + 1
  const w = lanes * 10 + 12
  const h = units.length * ROW
  return (
    <svg className="rails" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {local.map((e) => {
        const y1 = e.top * ROW + ROW / 2
        const y2 = e.bottom * ROW + ROW / 2
        const x = w - 10 - e.lane * 10
        const r = 6
        return (
          <path
            key={`${e.from}->${e.to}`}
            d={`M ${w} ${y1} H ${x + r} Q ${x} ${y1} ${x} ${y1 + r} V ${y2 - r} Q ${x} ${y2} ${x + r} ${y2} H ${w}`}
            data-satisfied={e.satisfied || undefined}
          />
        )
      })}
    </svg>
  )
}
