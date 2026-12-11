import { z } from "zod"

export const MasteryStatusSchema = z.enum(["unseen", "reading", "exercised", "proven"])
export type MasteryStatus = z.infer<typeof MasteryStatusSchema>

export const TrackMetaSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().default(""),
  color: z.string().nullable().optional(),
  order: z.number().default(99),
})
export type TrackMeta = z.infer<typeof TrackMetaSchema>

export const UnitSummarySchema = z.object({
  id: z.string(),
  track: z.string(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string().default(""),
  status: MasteryStatusSchema,
  order: z.number().default(0),
  prereqs: z.array(z.string()).default([]),
  missing_prereqs: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  has_lab: z.boolean().default(false),
  widget_count: z.number().default(0),
  source_count: z.number().default(0),
  checks_passed: z.number().default(0),
  checks_total: z.number().default(0),
  updated_at: z.string().nullable().optional(),
})
export type UnitSummary = z.infer<typeof UnitSummarySchema>

export const FrontierEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  satisfied: z.boolean(),
})

export const FrontierGraphSchema = z.object({
  workspace: z.string(),
  tracks: z.array(TrackMetaSchema),
  units: z.array(UnitSummarySchema),
  edges: z.array(FrontierEdgeSchema),
  counts: z.record(z.string(), z.number()),
})
export type FrontierGraph = z.infer<typeof FrontierGraphSchema>

export const CheckResultSchema = z.object({
  name: z.string(),
  passed: z.boolean(),
  detail: z.string().default(""),
})

export const LabRunResultSchema = z.object({
  unit_id: z.string(),
  ok: z.boolean(),
  exit_code: z.number(),
  duration_ms: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  checks: z.array(CheckResultSchema),
  artifacts: z.array(z.string()),
  data: z.record(z.string(), z.unknown()).default({}),
  ran_at: z.string(),
})
export type LabRunResult = z.infer<typeof LabRunResultSchema>

export const WidgetRefSchema = z.object({
  name: z.string(),
  title: z.string(),
  kind: z.enum(["structured", "freeform"]),
  relpath: z.string(),
})
export type WidgetRef = z.infer<typeof WidgetRefSchema>

export const SourceRefSchema = z.object({
  name: z.string(),
  kind: z.string(),
  relpath: z.string(),
  size: z.number(),
})
export type SourceRef = z.infer<typeof SourceRefSchema>

export const FoldItemSchema = z.object({
  index: z.number(),
  kind: z.string(),
  label: z.string(),
})
export type FoldItem = z.infer<typeof FoldItemSchema>

export const UnitDetailSchema = z.object({
  summary: UnitSummarySchema,
  notes_typ: z.string(),
  lab_py: z.string().nullable().optional(),
  unit_toml_raw: z.string(),
  folds: z.array(FoldItemSchema),
  widgets: z.array(WidgetRefSchema),
  sources: z.array(SourceRefSchema),
  arxiv: z.array(z.string()).default([]),
  last_run: LabRunResultSchema.nullable().optional(),
})
export type UnitDetail = z.infer<typeof UnitDetailSchema>

export const RenderResultSchema = z.object({
  unit_id: z.string(),
  ok: z.boolean(),
  hash: z.string(),
  theme: z.string(),
  pages: z.array(z.string()),
  error: z.string().nullable().optional(),
  compile_ms: z.number(),
})
export type RenderResult = z.infer<typeof RenderResultSchema>

export const HandoffResponseSchema = z.object({
  prompt: z.string(),
  emitted: z.boolean(),
})

async function fetchJson<T>(url: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`${res.status} ${text}`)
  }
  return schema.parse(await res.json())
}

export const api = {
  getFrontier: () => fetchJson("/api/frontier", FrontierGraphSchema),

  getUnit: (id: string) => fetchJson(`/api/units/${id}`, UnitDetailSchema),

  saveFile: async (id: string, path: string, content: string) => {
    const res = await fetch(`/api/units/${id}/file`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, content }),
    })
    if (!res.ok) throw new Error(await res.text())
  },

  setStatus: async (id: string, status: MasteryStatus) => {
    const res = await fetch(`/api/units/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    })
    if (!res.ok) throw new Error(await res.text())
  },

  renderTypst: (id: string, theme: "light" | "dark", reveal: number[]) => {
    const qs = new URLSearchParams({ theme })
    if (reveal.length > 0) qs.set("reveal", reveal.join(","))
    return fetchJson(`/api/units/${id}/render?${qs.toString()}`, RenderResultSchema)
  },

  runLab: (id: string) =>
    fetchJson(`/api/units/${id}/run`, LabRunResultSchema, {
      method: "POST",
    }),

  getWidgetText: async (id: string, name: string) => {
    const res = await fetch(`/api/units/${id}/widget/${encodeURIComponent(name)}`)
    if (!res.ok) throw new Error(await res.text())
    return res.text()
  },

  assetUrl: (id: string, relpath: string) => `/api/units/${id}/asset/${relpath}`,

  pullArxiv: async (id: string, arxivId: string) => {
    const res = await fetch(`/api/units/${id}/arxiv`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ arxiv_id: arxivId }),
    })
    if (!res.ok) throw new Error(await res.text())
    return res.json() as Promise<{ ok: boolean; saved: string[] }>
  },

  updateContext: async (ctx: {
    unit_id?: string
    active_pane?: string
    active_file?: string
    cursor_line?: number
    selection?: string
    revealed_folds?: number[]
  }) => {
    await fetch("/api/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ctx),
    }).catch(() => undefined)
  },

  handoff: (req: {
    mode: "advisor" | "challenge" | "zoom" | "widget"
    unit_id: string
    selection?: string
    note?: string
    emit_event?: boolean
  }) =>
    fetchJson("/api/handoff", HandoffResponseSchema, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    }),
}
