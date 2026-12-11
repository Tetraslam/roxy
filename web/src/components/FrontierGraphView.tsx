import type { FrontierGraph, MasteryStatus } from "../api"

interface FrontierGraphViewProps {
  graph: FrontierGraph
  activeUnitId: string | null
  onSelectUnit: (id: string) => void
}

const STATUS_STYLE: Record<MasteryStatus, { fill: string; stroke: string; label: string }> = {
  proven: { fill: "var(--ok-soft)", stroke: "var(--ok)", label: "proven" },
  exercised: { fill: "var(--blue-soft)", stroke: "var(--blue)", label: "exercised" },
  reading: { fill: "var(--accent-soft)", stroke: "var(--accent)", label: "reading" },
  unseen: { fill: "var(--surface)", stroke: "var(--border)", label: "unseen" },
}

export function FrontierGraphView({ graph, activeUnitId, onSelectUnit }: FrontierGraphViewProps) {
  // Position units by track columns for a crisp, readable DAG
  const colW = 290
  const rowH = 112
  const padX = 28
  const padY = 56

  const positions = new Map<string, { x: number; y: number }>()
  let maxRows = 1
  graph.tracks.forEach((tr, ti) => {
    const inTrack = graph.units.filter((u) => u.track === tr.id)
    maxRows = Math.max(maxRows, inTrack.length)
    inTrack.forEach((u, ui) => {
      positions.set(u.id, {
        x: padX + ti * colW,
        y: padY + ui * rowH,
      })
    })
  })

  const svgW = Math.max(760, padX * 2 + Math.max(1, graph.tracks.length) * colW - 30)
  const svgH = Math.max(360, padY + maxRows * rowH + 40)

  return (
    <div className="flex h-full flex-col overflow-auto p-6">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-bold tracking-tight text-[var(--ink)]">
            Knowledge Frontier
          </h1>
          <p className="text-[12.5px] text-[var(--ink-muted)]">
            Earned mastery across tracks — read by OpenCode so it stops over-explaining below your frontier
            and flags missing prerequisites.
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono-num text-[11px] text-[var(--ink-secondary)]">
          {(["proven", "exercised", "reading", "unseen"] as MasteryStatus[]).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border"
                style={{
                  background: STATUS_STYLE[st].fill,
                  borderColor: STATUS_STYLE[st].stroke,
                }}
              />
              {st}: {graph.counts[st] ?? 0}
            </span>
          ))}
        </div>
      </div>

      <div
        className="overflow-auto rounded-[4px] border bg-[var(--surface-raised)] p-4"
        style={{ borderColor: "var(--border)" }}
      >
        <svg width={svgW} height={svgH} className="block">
          <title>Knowledge Frontier Dependency Graph</title>
          <defs>
            <marker
              id="arrow-ok"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ok)" />
            </marker>
            <marker
              id="arrow-miss"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
            </marker>
          </defs>

          {/* Track column headers */}
          {graph.tracks.map((tr, ti) => (
            <text
              key={tr.id}
              x={padX + ti * colW}
              y={26}
              fill="var(--ink-muted)"
              fontSize="11"
              fontFamily="Commit Mono, monospace"
              fontWeight="600"
            >
              {tr.title.toUpperCase()}
            </text>
          ))}

          {/* Prerequisite edges */}
          {graph.edges.map((e) => {
            const a = positions.get(e.from)
            const b = positions.get(e.to)
            if (!a || !b) return null
            const sameCol = a.x === b.x
            const d = sameCol
              ? `M ${a.x + 125} ${a.y + 78} C ${a.x + 125} ${(a.y + 78 + b.y) / 2}, ${b.x + 125} ${(a.y + 78 + b.y) / 2}, ${b.x + 125} ${b.y}`
              : `M ${a.x + 250} ${a.y + 39} C ${a.x + 278} ${a.y + 39}, ${b.x - 28} ${b.y + 39}, ${b.x} ${b.y + 39}`
            return (
              <path
                key={`${e.from}->${e.to}`}
                d={d}
                fill="none"
                stroke={e.satisfied ? "var(--ok)" : "var(--accent)"}
                strokeWidth={1.5}
                strokeDasharray={e.satisfied ? undefined : "4 3"}
                markerEnd={e.satisfied ? "url(#arrow-ok)" : "url(#arrow-miss)"}
              />
            )
          })}

          {/* Unit cards */}
          {graph.units.map((u) => {
            const pos = positions.get(u.id)
            if (!pos) return null
            const st = STATUS_STYLE[u.status]
            const selected = u.id === activeUnitId
            return (
              <a
                key={u.id}
                href={`/?unit=${encodeURIComponent(u.id)}`}
                onClick={(e) => {
                  e.preventDefault()
                  onSelectUnit(u.id)
                }}
              >
                <g transform={`translate(${pos.x}, ${pos.y})`} className="cursor-pointer">
                  <rect
                    width={250}
                    height={78}
                    rx={4}
                    fill={st.fill}
                    stroke={selected ? "var(--ink)" : st.stroke}
                    strokeWidth={selected ? 2 : 1.2}
                  />
                  <text
                    x={12}
                    y={22}
                    fill="var(--ink)"
                    fontSize="12.5"
                    fontWeight="600"
                    fontFamily="Inter Variable, sans-serif"
                  >
                    {u.title.length > 29 ? `${u.title.slice(0, 28)}…` : u.title}
                  </text>
                  <text
                    x={12}
                    y={40}
                    fill="var(--ink-muted)"
                    fontSize="10.5"
                    fontFamily="Commit Mono, monospace"
                  >
                    {u.id}
                  </text>
                  <text
                    x={12}
                    y={62}
                    fill={st.stroke}
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="Commit Mono, monospace"
                  >
                    {st.label}
                    {u.checks_total > 0 ? ` · ${u.checks_passed}/${u.checks_total} checks` : ""}
                    {u.widget_count > 0 ? ` · ${u.widget_count}w` : ""}
                  </text>
                </g>
              </a>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
