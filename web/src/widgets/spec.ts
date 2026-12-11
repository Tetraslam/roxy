import { z } from "zod"

const Param = z.object({
  id: z.string().regex(/^[A-Za-z_]\w*$/),
  label: z.string(),
  min: z.number(),
  max: z.number(),
  step: z.number().positive().default(1),
  default: z.number(),
  unit: z.string().optional(),
})
export type Param = z.infer<typeof Param>

const Metric = z.object({
  label: z.string(),
  expr: z.string(),
  unit: z.string().optional(),
  precision: z.number().int().min(0).max(8).default(2),
})

const Curve = z.object({
  label: z.string(),
  expr: z.string(),
  color: z.enum(["accent", "blue", "muted", "ink", "green", "red", "ok"]).default("ink"),
  dashed: z.boolean().default(false),
})

export const WidgetSpec = z.object({
  title: z.string().default(""),
  subtitle: z.string().default(""),
  x: z
    .object({
      label: z.string().default("x"),
      min: z.number(),
      max: z.number(),
      steps: z.number().int().min(2).max(2000).default(120),
    })
    .refine((x) => x.max > x.min, "x.max must be greater than x.min"),
  yLabel: z.string().default(""),
  params: z.array(Param).default([]),
  metrics: z.array(Metric).default([]),
  curves: z.array(Curve).default([]),
  note: z.string().default(""),
})
export type WidgetSpec = z.infer<typeof WidgetSpec>

const MATH = Object.getOwnPropertyNames(Math)

/** Compile an arithmetic expression over the spec's parameters, `x`, and Math. */
export function compile(expr: string, names: string[]): (values: number[]) => number {
  const args = [...MATH, ...names]
  // Widget specs are my own files in my own workspace, so evaluating them is fine.
  const fn = new Function(...args, `"use strict"; return (${expr});`) as (...a: unknown[]) => unknown
  const math = MATH.map((k) => (Math as unknown as Record<string, unknown>)[k])
  return (values) => {
    const out = fn(...math, ...values)
    return typeof out === "number" ? out : Number.NaN
  }
}

export type Ticks = { ticks: number[]; decimals: number; step: number }

export function niceTicks(min: number, max: number, target = 5): Ticks {
  const span = max - min
  if (!(span > 0)) return { ticks: [min], decimals: 0, step: 1 }
  const raw = span / target
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag
  const ticks: number[] = []
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  }
  return { ticks, decimals: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)), step }
}

/** Ticks whose first and last values enclose the data, so no curve leaves the frame. */
export function niceDomain(min: number, max: number, target = 5): Ticks {
  const { step } = niceTicks(min, max, target)
  const lo = Math.floor(min / step + 1e-9) * step
  const hi = Math.ceil(max / step - 1e-9) * step
  return niceTicks(lo, hi > lo ? hi : lo + step, Math.round((hi - lo) / step) || 1)
}

export function decimalsOf(step: number): number {
  const s = String(step)
  const i = s.indexOf(".")
  return i < 0 ? 0 : s.length - i - 1
}
