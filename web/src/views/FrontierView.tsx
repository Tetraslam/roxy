import { useEffect, useMemo, useRef, useState } from "react"
import { api, type Edge, type Frontier, MASTERY, type UnitSummary } from "../lib/api"
import { useKeys } from "../lib/keys"
import { getPref } from "../lib/prefs"
import { keys, prefetch } from "../lib/query"
import { go, hrefFor } from "../lib/router"
import { flipTheme } from "../ui/actions"
import { Kbd, MasteryMark } from "../ui/bits"
import { palette } from "../ui/palette"

const ROW = 60

function warm(id: string) {
  prefetch(keys.unit(id), () => api.unit(id))
  prefetch(keys.doc(id), () => api.doc(id))
}

/** The contents page: every track in order, with where I am in each. */
export function FrontierView({
  frontier,
  error,
}: {
  frontier: Frontier | undefined
  error: Error | undefined
}) {
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<Set<string> | null>(null)
  const [cursor, setCursor] = useState<string | null>(() => getPref("last"))
  const search = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    document.title = "roxy"
  }, [])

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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const units = frontier?.units ?? []
    if (!q) return units
    return units.filter(
      (u) =>
        hits?.has(u.id) || `${u.title} ${u.subtitle} ${u.id} ${u.tags.join(" ")}`.toLowerCase().includes(q),
    )
  }, [frontier, query, hits])

  const ids = visible.map((u) => u.id)
  const at = cursor ? ids.indexOf(cursor) : -1
  const current = at >= 0 ? ids[at] : (ids[0] ?? null)

  useEffect(() => {
    if (current) warm(current)
  }, [current])

  const move = (by: number) => {
    if (ids.length === 0) return
    const i = Math.min(ids.length - 1, Math.max(0, Math.max(at, 0) + by))
    setCursor(ids[i])
    document.getElementById(`row-${ids[i]}`)?.scrollIntoView({ block: "nearest" })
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

      {frontier.units.length === 0 && (
        <p className="frontier-msg">
          no units yet. a unit is a folder at units/&lt;track&gt;/&lt;slug&gt;/ with a unit.toml and a
          notes.typ, and opencode's roxy skill knows how to write one.
        </p>
      )}
      {frontier.units.length > 0 && visible.length === 0 && (
        <p className="frontier-msg">nothing matches "{query.trim()}".</p>
      )}

      {frontier.tracks.map((track) => {
        const units = visible.filter((u) => u.track === track.id)
        if (units.length === 0) return null
        return (
          <section key={track.id} className="track">
            <header>
              <h2>{track.title}</h2>
              {track.description && <p>{track.description}</p>}
            </header>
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
  // Short edges take the inner lane; longer ones step outward past them.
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
  const width = 10 + lanes * 9
  return (
    <svg
      className="rails"
      width={width}
      height={units.length * ROW}
      style={{ left: -width - 4 }}
      aria-hidden="true"
    >
      {local.map((e) => {
        const x = width - 6 - e.lane * 9
        const y1 = e.top * ROW + ROW / 2
        const y2 = e.bottom * ROW + ROW / 2
        return (
          <path
            key={`${e.from}>${e.to}`}
            d={`M${width} ${y1} H${x + 5} Q${x} ${y1} ${x} ${y1 + 5} V${y2 - 5} Q${x} ${y2} ${x + 5} ${y2} H${width}`}
            data-satisfied={e.satisfied}
          />
        )
      })}
    </svg>
  )
}
