import { z } from "zod"

export const MASTERY = ["unseen", "reading", "exercised", "proven"] as const
export const MasterySchema = z.enum(MASTERY)
export type Mastery = z.infer<typeof MasterySchema>

const TrackSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().default(""),
  order: z.number().default(99),
})
export type Track = z.infer<typeof TrackSchema>

const UnitSummarySchema = z.object({
  id: z.string(),
  track: z.string(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string().default(""),
  status: MasterySchema,
  order: z.number().default(0),
  prereqs: z.array(z.string()).default([]),
  missing_prereqs: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  has_lab: z.boolean().default(false),
  widget_count: z.number().default(0),
  source_count: z.number().default(0),
  checks_passed: z.number().default(0),
  checks_total: z.number().default(0),
})
export type UnitSummary = z.infer<typeof UnitSummarySchema>

const EdgeSchema = z.object({ from: z.string(), to: z.string(), satisfied: z.boolean() })
export type Edge = z.infer<typeof EdgeSchema>

const FrontierSchema = z.object({
  workspace: z.string(),
  tracks: z.array(TrackSchema),
  units: z.array(UnitSummarySchema),
  edges: z.array(EdgeSchema),
  counts: z.record(z.string(), z.number()),
})
export type Frontier = z.infer<typeof FrontierSchema>

const CheckSchema = z.object({ name: z.string(), passed: z.boolean(), detail: z.string().default("") })
export type Check = z.infer<typeof CheckSchema>

const LabRunSchema = z.object({
  unit_id: z.string(),
  ok: z.boolean(),
  exit_code: z.number(),
  duration_ms: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  checks: z.array(CheckSchema),
  artifacts: z.array(z.string()),
  data: z.record(z.string(), z.unknown()).default({}),
  ran_at: z.string(),
})
export type LabRun = z.infer<typeof LabRunSchema>

const WidgetRefSchema = z.object({
  name: z.string(),
  title: z.string(),
  kind: z.enum(["structured", "freeform"]),
  relpath: z.string(),
})
export type WidgetRef = z.infer<typeof WidgetRefSchema>

const SourceRefSchema = z.object({
  name: z.string(),
  kind: z.string(),
  relpath: z.string(),
  size: z.number(),
})
export type SourceRef = z.infer<typeof SourceRefSchema>

const UnitDetailSchema = z.object({
  summary: UnitSummarySchema,
  notes_typ: z.string(),
  lab_py: z.string().nullish(),
  unit_toml_raw: z.string(),
  widgets: z.array(WidgetRefSchema),
  sources: z.array(SourceRefSchema),
  arxiv: z.array(z.string()).default([]),
  last_run: LabRunSchema.nullish(),
})
export type UnitDetail = z.infer<typeof UnitDetailSchema>

const RenderHtmlSchema = z.object({
  unit_id: z.string(),
  ok: z.boolean(),
  hash: z.string(),
  html: z.string(),
  css: z.string(),
  error: z.string().nullish(),
  compile_ms: z.number(),
})
export type RenderHtml = z.infer<typeof RenderHtmlSchema>

const HandoffSchema = z.object({ prompt: z.string(), emitted: z.boolean() })

export const HANDOFF_MODES = ["advisor", "challenge", "zoom", "widget"] as const
export type HandoffMode = (typeof HANDOFF_MODES)[number]

export type Focus = {
  unit_id?: string
  active_pane?: string
  active_file?: string
  cursor_line?: number
  selection?: string
  revealed_folds: number[]
}

async function errorOf(res: Response): Promise<Error> {
  const text = await res.text()
  try {
    const parsed = JSON.parse(text) as { error?: string }
    if (parsed.error) return new Error(parsed.error)
  } catch {
    // not json: fall through to the raw body
  }
  return new Error(text || `${res.status} ${res.statusText}`)
}

async function getJson<T>(url: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) throw await errorOf(res)
  return schema.parse(await res.json())
}

async function send(url: string, method: string, body: unknown): Promise<Response> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await errorOf(res)
  return res
}

export const api = {
  frontier: () => getJson("/api/frontier", FrontierSchema),
  searchIds: async (q: string) => {
    const res = await getJson(
      `/api/units?q=${encodeURIComponent(q)}`,
      z.object({ units: z.array(z.object({ id: z.string() })) }),
    )
    return res.units.map((u) => u.id)
  },
  unit: (id: string) => getJson(`/api/units/${id}`, UnitDetailSchema),
  doc: (id: string) => getJson(`/api/units/${id}/render?format=html`, RenderHtmlSchema),
  saveFile: (id: string, path: string, content: string) =>
    send(`/api/units/${id}/file`, "PUT", { path, content }),
  setStatus: (id: string, status: Mastery) => send(`/api/units/${id}/status`, "PATCH", { status }),
  runLab: (id: string) => getJson(`/api/units/${id}/run`, LabRunSchema, { method: "POST" }),
  widgetText: async (id: string, name: string) => {
    const res = await fetch(`/api/units/${id}/widget/${encodeURIComponent(name)}`)
    if (!res.ok) throw await errorOf(res)
    return res.text()
  },
  assetUrl: (id: string, relpath: string) => `/api/units/${id}/asset/${relpath}`,
  assetText: async (id: string, relpath: string) => {
    const res = await fetch(`/api/units/${id}/asset/${relpath}`)
    if (!res.ok) throw await errorOf(res)
    return res.text()
  },
  pullArxiv: (id: string, arxivId: string) => send(`/api/units/${id}/arxiv`, "POST", { arxiv_id: arxivId }),
  postFocus: (focus: Focus) => {
    void fetch("/api/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(focus),
    }).catch(() => undefined)
  },
  handoff: async (req: { mode: HandoffMode; unit_id: string; selection?: string; note?: string }) => {
    const res = await send("/api/handoff", "POST", { ...req, emit_event: true })
    return HandoffSchema.parse(await res.json())
  },
}
