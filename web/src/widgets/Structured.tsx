import { useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { compile, decimalsOf, niceDomain, niceTicks, type Param, WidgetSpec } from "./spec"

const STROKE: Record<string, string> = {
  accent: "var(--accent-line)",
  blue: "var(--blue)",
  muted: "var(--ink-3)",
  ink: "var(--ink)",
  green: "var(--green)",
  ok: "var(--green)",
  red: "var(--red)",
}

type Parsed = { spec: WidgetSpec; error: null } | { spec: null; error: string }

function parse(raw: string): Parsed {
  try {
    const res = WidgetSpec.safeParse(JSON.parse(raw))
    if (res.success) return { spec: res.data, error: null }
    const issue = res.error.issues[0]
    return { spec: null, error: `${issue.path.join(".") || "spec"}: ${issue.message}` }
  } catch (err) {
    return { spec: null, error: err instanceof Error ? err.message : String(err) }
  }
}

/** A parameter-driven plot with readouts, described by a `widgets/*.json` spec. */
export function Structured({ raw }: { raw: string }) {
  const parsed = useMemo(() => parse(raw), [raw])
  // Keep the last spec that parsed, so a half-typed edit doesn't blank the figure.
  const lastGood = useRef<WidgetSpec | null>(null)
  if (parsed.spec) lastGood.current = parsed.spec
  const spec = parsed.spec ?? lastGood.current
  if (!spec) return <p className="wg-error">this widget's json doesn't parse. {parsed.error}</p>
  return (
    <>
      <Figure spec={spec} />
      {parsed.error && <p className="wg-error">showing the last version that parsed. {parsed.error}</p>}
    </>
  )
}

function Figure({ spec }: { spec: WidgetSpec }) {
  const [values, setValues] = useState<Record<string, number>>({})
  const value = (p: Param) => values[p.id] ?? p.default
  const changed = spec.params.some((p) => value(p) !== p.default)

  const model = useMemo(() => {
    const names = spec.params.map((p) => p.id)
    try {
      return {
        error: null,
        curves: spec.curves.map((c) => compile(c.expr, [...names, "x"])),
        metrics: spec.metrics.map((m) => compile(m.expr, names)),
      }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err), curves: [], metrics: [] }
    }
  }, [spec])

  const args = spec.params.map(value)
  const xs = useMemo(() => {
    const { min, max, steps } = spec.x
    return Array.from({ length: steps + 1 }, (_, i) => min + ((max - min) * i) / steps)
  }, [spec.x])
  const series = model.curves.map((f) => xs.map((x) => f([...args, x])))
  const metrics = model.metrics.map((f) => f(args))

  return (
    <figure className="wg">
      <div className="wg-body">
        <div className="wg-main">
          <Plot spec={spec} xs={xs} series={series} />
          {spec.metrics.length > 0 && (
            <dl className="wg-metrics">
              {spec.metrics.map((m, i) => (
                <div key={m.label}>
                  <dd>
                    {Number.isFinite(metrics[i]) ? metrics[i].toFixed(m.precision) : "n/a"}
                    {m.unit && <span className="wg-unit">{m.unit}</span>}
                  </dd>
                  <dt>{m.label}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
        {spec.params.length > 0 && (
          <div className="wg-params">
            {spec.params.map((p) => (
              <Slider
                key={p.id}
                param={p}
                value={value(p)}
                onChange={(v) => setValues((s) => ({ ...s, [p.id]: v }))}
              />
            ))}
            <button type="button" className="link wg-reset" disabled={!changed} onClick={() => setValues({})}>
              reset
            </button>
          </div>
        )}
      </div>
      {model.error && <p className="wg-error">an expression in this spec doesn't compile. {model.error}</p>}
      <figcaption>
        {spec.title && <strong>{spec.title}. </strong>}
        {spec.subtitle}
        {spec.note && <span className="wg-note">{spec.note}</span>}
      </figcaption>
    </figure>
  )
}

function Slider({ param, value, onChange }: { param: Param; value: number; onChange: (v: number) => void }) {
  const id = useId()
  const decimals = decimalsOf(param.step)
  return (
    <div className="wg-param">
      <label htmlFor={id}>{param.label}</label>
      <output htmlFor={id}>
        {value.toFixed(decimals)}
        {param.unit && <span className="wg-unit">{param.unit}</span>}
      </output>
      <input
        id={id}
        type="range"
        min={param.min}
        max={param.max}
        step={param.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(param.default)}
      />
    </div>
  )
}

const M = { top: 10, bottom: 38, left: 46 }

function Plot({ spec, xs, series }: { spec: WidgetSpec; xs: number[]; series: number[][] }) {
  const host = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const [probe, setProbe] = useState<number | null>(null)

  useLayoutEffect(() => {
    if (!host.current) return
    setWidth(Math.round(host.current.getBoundingClientRect().width))
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(host.current)
    return () => ro.disconnect()
  }, [])

  const height = Math.round(Math.min(340, Math.max(220, width * 0.52)))
  const labelW = Math.min(190, Math.max(0, ...spec.curves.map((c) => c.label.length * 6.3 + 14)))
  const right = width > 380 ? labelW : 12
  const x0 = M.left
  const x1 = Math.max(x0 + 10, width - right)
  const y0 = height - M.bottom
  const y1 = M.top

  const finite = series.flat().filter(Number.isFinite)
  let lo = finite.length ? Math.min(...finite) : 0
  let hi = finite.length ? Math.max(...finite) : 1
  if (lo > 0 && lo < hi * 0.4) lo = 0
  if (hi === lo) hi = lo + 1
  const yt = niceDomain(lo, hi, 4)
  lo = yt.ticks[0]
  hi = yt.ticks[yt.ticks.length - 1]
  const xt = niceTicks(spec.x.min, spec.x.max, width > 520 ? 8 : 5)

  const sx = (x: number) => x0 + ((x - spec.x.min) / (spec.x.max - spec.x.min)) * (x1 - x0)
  const sy = (y: number) => y0 - ((y - lo) / (hi - lo)) * (y0 - y1)

  const paths = series.map((ys) => {
    let d = ""
    let pen = false
    ys.forEach((y, i) => {
      if (!Number.isFinite(y)) {
        pen = false
        return
      }
      d += `${pen ? "L" : "M"}${sx(xs[i]).toFixed(1)} ${sy(y).toFixed(1)}`
      pen = true
    })
    return d
  })

  // Labels sit at the end of their curve; nudge apart the ones that collide.
  const ends = series
    .map((ys, i) => ({ i, y: sy(ys[ys.length - 1]) }))
    .filter((e) => Number.isFinite(e.y))
    .sort((a, b) => a.y - b.y)
  for (let k = 1; k < ends.length; k++) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 14)
  for (let k = ends.length - 1; k >= 0; k--) {
    const cap = k === ends.length - 1 ? y0 : ends[k + 1].y - 14
    ends[k].y = Math.min(ends[k].y, cap)
  }

  const move = (clientX: number) => {
    const box = host.current?.getBoundingClientRect()
    if (!box) return
    const t = (clientX - box.left - x0) / (x1 - x0)
    setProbe(Math.round(Math.min(1, Math.max(0, t)) * (xs.length - 1)))
  }
  const step = (by: number) =>
    setProbe((p) => Math.min(xs.length - 1, Math.max(0, (p ?? Math.floor(xs.length / 2)) + by)))

  const xDecimals = Math.max(xt.decimals, Number.isInteger((spec.x.max - spec.x.min) / spec.x.steps) ? 0 : 1)

  return (
    <div className="wg-plot" ref={host}>
      <div className="wg-readout" aria-live="off">
        <span className="wg-ylabel">{spec.yLabel}</span>
        {probe !== null && (
          <span className="wg-probe">
            <span>
              x <b>{xs[probe].toFixed(xDecimals)}</b>
            </span>
            {spec.curves.map((c, i) => (
              <span key={c.label} data-series={c.color}>
                <i style={{ background: STROKE[c.color] }} />
                <b>{Number.isFinite(series[i]?.[probe]) ? series[i][probe].toFixed(2) : "n/a"}</b>
              </span>
            ))}
          </span>
        )}
      </div>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${spec.title}. arrow keys move the probe.`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the plot takes focus so arrow keys can probe it
          tabIndex={0}
          onPointerMove={(e) => move(e.clientX)}
          onPointerLeave={() => setProbe(null)}
          onBlur={() => setProbe(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") step(e.shiftKey ? 10 : 1)
            else if (e.key === "ArrowLeft") step(e.shiftKey ? -10 : -1)
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          {yt.ticks.map((t) => (
            <g key={t}>
              <line className="wg-grid" x1={x0} x2={x1} y1={sy(t)} y2={sy(t)} />
              <text className="wg-tick" x={x0 - 8} y={sy(t)} textAnchor="end" dominantBaseline="central">
                {t.toFixed(yt.decimals)}
              </text>
            </g>
          ))}
          <line
            className="wg-axis"
            x1={sx(xt.ticks[0])}
            x2={sx(xt.ticks[xt.ticks.length - 1])}
            y1={y0 + 6}
            y2={y0 + 6}
          />
          {xt.ticks.map((t) => (
            <g key={t}>
              <line className="wg-axis" x1={sx(t)} x2={sx(t)} y1={y0 + 6} y2={y0 + 10} />
              <text className="wg-tick" x={sx(t)} y={y0 + 22} textAnchor="middle">
                {t.toFixed(xt.decimals)}
              </text>
            </g>
          ))}
          <text className="wg-xlabel" x={(x0 + x1) / 2} y={height - 2} textAnchor="middle">
            {spec.x.label}
          </text>
          {probe !== null && (
            <line className="wg-rule" x1={sx(xs[probe])} x2={sx(xs[probe])} y1={y1} y2={y0 + 6} />
          )}
          {spec.curves.map((c, i) => (
            <path
              key={c.label}
              d={paths[i]}
              fill="none"
              stroke={STROKE[c.color]}
              strokeWidth={c.color === "muted" ? 1.25 : 1.75}
              strokeDasharray={c.dashed ? "5 4" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {probe !== null &&
            spec.curves.map((c, i) =>
              Number.isFinite(series[i]?.[probe]) ? (
                <circle
                  key={c.label}
                  cx={sx(xs[probe])}
                  cy={sy(series[i][probe])}
                  r={3.25}
                  fill={STROKE[c.color]}
                  stroke="var(--paper)"
                  strokeWidth={1.5}
                />
              ) : null,
            )}
          {width > 380 &&
            ends.map((e) => (
              <text
                key={e.i}
                className="wg-end"
                x={x1 + 8}
                y={e.y}
                dominantBaseline="central"
                fill={STROKE[spec.curves[e.i].color]}
              >
                {spec.curves[e.i].label}
              </text>
            ))}
        </svg>
      )}
      {width > 0 && width <= 380 && (
        <ul className="wg-legend">
          {spec.curves.map((c) => (
            <li key={c.label}>
              <i style={{ background: STROKE[c.color] }} />
              {c.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
