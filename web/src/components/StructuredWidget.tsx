import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider"
import { useEffect, useMemo, useRef, useState } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import { z } from "zod"

const ParamSchema = z.object({
  id: z.string(),
  label: z.string(),
  min: z.number(),
  max: z.number(),
  step: z.number().default(0.1),
  default: z.number(),
  unit: z.string().optional(),
})

const MetricReadoutSchema = z.object({
  label: z.string(),
  expr: z.string(),
  unit: z.string().optional(),
  precision: z.number().default(3),
})

const CurveSpecSchema = z.object({
  label: z.string(),
  expr: z.string(),
  color: z.enum(["accent", "blue", "ok", "muted"]).default("accent"),
  dashed: z.boolean().optional(),
})

const StructuredWidgetSpecSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  x: z
    .object({
      label: z.string().default("x"),
      min: z.number().default(0),
      max: z.number().default(10),
      steps: z.number().default(120),
    })
    .optional(),
  yLabel: z.string().optional(),
  params: z.array(ParamSchema).default([]),
  metrics: z.array(MetricReadoutSchema).default([]),
  curves: z.array(CurveSpecSchema).default([]),
  note: z.string().optional(),
})

type StructuredWidgetSpec = z.infer<typeof StructuredWidgetSpecSchema>

const MATH_ENV: Record<string, unknown> = {
  abs: Math.abs,
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  log2: Math.log2,
  log10: Math.log10,
  sqrt: Math.sqrt,
  pow: Math.pow,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  tanh: Math.tanh,
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  ceil: Math.ceil,
  pi: Math.PI,
  e: Math.E,
}

function compileExpr(expr: string, varNames: string[]): (vals: Record<string, number>) => number {
  const keys = [...Object.keys(MATH_ENV), ...varNames]
  try {
    // Expressions come from local workspace widget JSON files authored by the user or agent.
    const fn = new Function(...keys, `"use strict"; return (${expr});`) as (...args: unknown[]) => number
    return (vals) => {
      try {
        const args = [
          ...Object.values(MATH_ENV),
          ...varNames.map((k) => (Number.isFinite(vals[k]) ? vals[k] : 0)),
        ]
        const out = fn(...args)
        return typeof out === "number" && Number.isFinite(out) ? out : Number.NaN
      } catch {
        return Number.NaN
      }
    }
  } catch {
    return () => Number.NaN
  }
}

function fmtVal(n: number, precision: number): string {
  if (!Number.isFinite(n)) return "—"
  const abs = Math.abs(n)
  if (abs >= 1e6 || (abs > 0 && abs < 1e-4)) return n.toExponential(2)
  return n.toFixed(precision)
}

interface StructuredWidgetProps {
  rawJson: string
  dark: boolean
}

export function StructuredWidget({ rawJson, dark }: StructuredWidgetProps) {
  const parsed = useMemo(() => {
    try {
      return { ok: true as const, spec: StructuredWidgetSpecSchema.parse(JSON.parse(rawJson)) }
    } catch (e) {
      return { ok: false as const, error: String(e) }
    }
  }, [rawJson])

  if (!parsed.ok) {
    return (
      <div
        className="rounded-[3px] border p-3 font-mono-num text-[11px] text-[var(--err)]"
        style={{ borderColor: "var(--border)", background: "var(--err-soft)" }}
      >
        invalid structured widget spec: {parsed.error}
      </div>
    )
  }

  return <StructuredWidgetBody spec={parsed.spec} dark={dark} />
}

function StructuredWidgetBody({ spec, dark }: { spec: StructuredWidgetSpec; dark: boolean }) {
  const [values, setValues] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {}
    for (const p of spec.params) init[p.id] = p.default
    return init
  })

  useEffect(() => {
    const init: Record<string, number> = {}
    for (const p of spec.params) init[p.id] = p.default
    setValues(init)
  }, [spec])

  const paramKeys = useMemo(() => spec.params.map((p) => p.id), [spec.params])

  const compiledMetrics = useMemo(
    () => spec.metrics.map((m) => ({ ...m, evalFn: compileExpr(m.expr, paramKeys) })),
    [spec.metrics, paramKeys],
  )

  const compiledCurves = useMemo(
    () => spec.curves.map((c) => ({ ...c, evalFn: compileExpr(c.expr, ["x", ...paramKeys]) })),
    [spec.curves, paramKeys],
  )

  const plotRef = useRef<HTMLDivElement | null>(null)
  const uplotRef = useRef<uPlot | null>(null)

  const plotData = useMemo<uPlot.AlignedData>(() => {
    if (!spec.x || compiledCurves.length === 0) return [[]]
    const steps = Math.max(20, Math.min(400, spec.x.steps))
    const xs: number[] = []
    for (let i = 0; i <= steps; i++) {
      xs.push(spec.x.min + ((spec.x.max - spec.x.min) * i) / steps)
    }
    const ys = compiledCurves.map((c) => xs.map((x) => c.evalFn({ ...values, x })))
    return [xs, ...ys]
  }, [spec.x, compiledCurves, values])

  const plotDataRef = useRef<uPlot.AlignedData>([[]])
  plotDataRef.current = plotData

  useEffect(() => {
    void dark
    const el = plotRef.current
    if (!el || !spec.x || compiledCurves.length === 0) return
    const css = getComputedStyle(document.documentElement)
    const colorMap: Record<string, string> = {
      accent: css.getPropertyValue("--accent").trim() || "#c84b28",
      blue: css.getPropertyValue("--blue").trim() || "#234b7a",
      ok: css.getPropertyValue("--ok").trim() || "#256f46",
      muted: css.getPropertyValue("--ink-muted").trim() || "#787368",
    }
    const grid = css.getPropertyValue("--rule").trim() || "#e6e0d3"
    const inkMuted = css.getPropertyValue("--ink-muted").trim() || "#787368"

    const width = Math.max(280, el.clientWidth || 520)
    const opts: uPlot.Options = {
      width,
      height: 210,
      padding: [10, 14, 4, 4],
      legend: { show: false },
      cursor: { show: true, points: { show: false } },
      scales: { x: { time: false } },
      axes: [
        {
          stroke: inkMuted,
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          font: '10px "Commit Mono", monospace',
          label: spec.x.label,
          labelSize: 14,
          labelFont: '10px "Commit Mono", monospace',
        },
        {
          stroke: inkMuted,
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          font: '10px "Commit Mono", monospace',
          size: 52,
          label: spec.yLabel,
          labelSize: 14,
          labelFont: '10px "Commit Mono", monospace',
        },
      ],
      series: [
        {},
        ...compiledCurves.map((c) => ({
          label: c.label,
          stroke: colorMap[c.color] ?? colorMap.accent,
          width: 2,
          dash: c.dashed ? [5, 4] : undefined,
          points: { show: false },
        })),
      ],
    }

    if (uplotRef.current) {
      uplotRef.current.destroy()
      uplotRef.current = null
    }
    const inst = new uPlot(opts, plotDataRef.current, el)
    uplotRef.current = inst

    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 100) {
        inst.setSize({ width: el.clientWidth, height: 210 })
      }
    })
    ro.observe(el)

    return () => {
      ro.disconnect()
      inst.destroy()
      uplotRef.current = null
    }
  }, [spec, compiledCurves, dark])

  useEffect(() => {
    if (uplotRef.current && plotData[0].length > 0) {
      uplotRef.current.setData(plotData)
    }
  }, [plotData])

  return (
    <section
      className="rounded-[4px] border bg-[var(--surface-raised)] p-4"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div>
          <h3 className="text-[13px] font-semibold text-[var(--ink)]">{spec.title}</h3>
          {spec.subtitle && <p className="text-[11.5px] text-[var(--ink-muted)]">{spec.subtitle}</p>}
        </div>
        <span className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
          structured widget
        </span>
      </div>

      {/* Live computed readouts */}
      {compiledMetrics.length > 0 && (
        <div
          className="mb-3 grid grid-cols-2 gap-2 border-y py-2.5 sm:grid-cols-4"
          style={{ borderColor: "var(--rule)" }}
        >
          {compiledMetrics.map((m) => {
            const val = m.evalFn(values)
            return (
              <div key={m.label}>
                <div className="text-[10.5px] text-[var(--ink-muted)]">{m.label}</div>
                <div className="font-mono-num text-[14px] font-semibold text-[var(--ink)]">
                  {fmtVal(val, m.precision)}
                  {m.unit ? (
                    <span className="ml-1 text-[10.5px] font-normal text-[var(--ink-muted)]">{m.unit}</span>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Plot + legend */}
      {spec.x && compiledCurves.length > 0 && (
        <div className="mb-3">
          <div className="mb-1 flex flex-wrap gap-3 font-mono-num text-[10.5px]">
            {compiledCurves.map((c) => (
              <span key={c.label} className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <span
                  className="inline-block h-0.5 w-3"
                  style={{
                    background:
                      c.color === "blue"
                        ? "var(--blue)"
                        : c.color === "ok"
                          ? "var(--ok)"
                          : c.color === "muted"
                            ? "var(--ink-muted)"
                            : "var(--accent)",
                  }}
                />
                {c.label}
              </span>
            ))}
          </div>
          <div ref={plotRef} className="w-full" />
        </div>
      )}

      {/* Interactive parameter sliders */}
      {spec.params.length > 0 && (
        <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 sm:grid-cols-2">
          {spec.params.map((p) => {
            const cur = values[p.id] ?? p.default
            return (
              <div key={p.id} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--ink-secondary)]">{p.label}</span>
                  <span className="font-mono-num text-[var(--ink)]">
                    {cur}
                    {p.unit ? ` ${p.unit}` : ""}
                  </span>
                </div>
                <Slider
                  value={cur}
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  onValueChange={(v) => {
                    const num = typeof v === "number" ? v : (v[0] ?? p.default)
                    setValues((prev) => ({ ...prev, [p.id]: num }))
                  }}
                >
                  <SliderControl className="relative flex h-4 w-full cursor-pointer items-center touch-none">
                    <SliderTrack className="relative h-1 w-full rounded-full bg-[var(--border)]">
                      <SliderIndicator className="absolute h-full rounded-full bg-[var(--accent)]" />
                      <SliderThumb
                        aria-label={p.label}
                        className="block h-3 w-3 rounded-full border bg-[var(--surface-raised)]"
                        style={{ borderColor: "var(--ink)" }}
                      />
                    </SliderTrack>
                  </SliderControl>
                </Slider>
              </div>
            )
          })}
        </div>
      )}

      {spec.note && (
        <p className="mt-3 font-serif-reading text-[12.5px] italic text-[var(--ink-muted)]">{spec.note}</p>
      )}
    </section>
  )
}
