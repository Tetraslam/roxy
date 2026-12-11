import {
  BookOpenText,
  CheckCircle,
  Code,
  Cube,
  FilePdf,
  Flask,
  FloppyDisk,
  LockKey,
  LockKeyOpen,
  Play,
  Sparkle,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { api, type LabRunResult, type MasteryStatus, type RenderResult, type UnitDetail } from "../api"
import { CodeEditor } from "./CodeEditor"
import { FreeformWidget } from "./FreeformWidget"
import { StructuredWidget } from "./StructuredWidget"

export type UnitPane = "monograph" | "lab" | "widgets" | "sources"

interface UnitStudioProps {
  unit: UnitDetail
  pane: UnitPane
  onPaneChange: (p: UnitPane) => void
  dark: boolean
  vimMode: boolean
  onToggleVim: () => void
  onRefresh: () => void
  onSelectUnit: (id: string) => void
}

const STATUSES: MasteryStatus[] = ["unseen", "reading", "exercised", "proven"]

export function UnitStudio({
  unit,
  pane,
  onPaneChange,
  dark,
  vimMode,
  onToggleVim,
  onRefresh,
  onSelectUnit,
}: UnitStudioProps) {
  const [splitEditor, setSplitEditor] = useState(false)
  const [notesDraft, setNotesDraft] = useState(unit.notes_typ)
  const [labDraft, setLabDraft] = useState(unit.lab_py ?? "")
  const [dirtyNotes, setDirtyNotes] = useState(false)
  const [dirtyLab, setDirtyLab] = useState(false)
  const [revealedFolds, setRevealedFolds] = useState<number[]>([])
  const [renderRes, setRenderRes] = useState<RenderResult | null>(null)
  const [compiling, setCompiling] = useState(false)
  const [runningLab, setRunningLab] = useState(false)
  const [lastRun, setLastRun] = useState<LabRunResult | null>(unit.last_run ?? null)
  const [widgetContents, setWidgetContents] = useState<Record<string, string>>({})
  const [arxivInput, setArxivInput] = useState("")
  const [pullingArxiv, setPullingArxiv] = useState(false)
  const [activeSource, setActiveSource] = useState<string | null>(null)
  const [sourceText, setSourceText] = useState<string | null>(null)
  const cursorLineRef = useRef<number | undefined>(undefined)

  // Reset drafts & folds when switching units
  useEffect(() => {
    setNotesDraft(unit.notes_typ)
    setLabDraft(unit.lab_py ?? "")
    setDirtyNotes(false)
    setDirtyLab(false)
    setRevealedFolds([])
    setLastRun(unit.last_run ?? null)
    setActiveSource(unit.sources[0]?.relpath ?? null)
  }, [unit.notes_typ, unit.lab_py, unit.last_run, unit.sources])

  // Compile Typst live whenever unit, theme, or revealed folds change
  const compileNow = useCallback(async () => {
    setCompiling(true)
    try {
      const res = await api.renderTypst(unit.summary.id, dark ? "dark" : "light", revealedFolds)
      setRenderRes(res)
    } catch (e) {
      toast.error(`Typst render failed: ${String(e)}`)
    } finally {
      setCompiling(false)
    }
  }, [unit.summary.id, dark, revealedFolds])

  useEffect(() => {
    void compileNow()
  }, [compileNow])

  // Fetch widget files for the active unit
  useEffect(() => {
    let alive = true
    const load = async () => {
      const entries = await Promise.all(
        unit.widgets.map(async (w) => {
          try {
            const text = await api.getWidgetText(unit.summary.id, w.name)
            return [w.name, text] as const
          } catch {
            return [w.name, ""] as const
          }
        }),
      )
      if (alive) {
        setWidgetContents(Object.fromEntries(entries))
      }
    }
    void load()
    return () => {
      alive = false
    }
  }, [unit.summary.id, unit.widgets])

  // Fetch plain text preview when selecting a .tex/.md/.txt source
  useEffect(() => {
    if (!activeSource || activeSource.endsWith(".pdf")) {
      setSourceText(null)
      return
    }
    let alive = true
    fetch(api.assetUrl(unit.summary.id, activeSource))
      .then((r) => r.text())
      .then((t) => {
        if (alive) setSourceText(t)
      })
      .catch(() => {
        if (alive) setSourceText(null)
      })
    return () => {
      alive = false
    }
  }, [unit.summary.id, activeSource])

  // Keep daemon focus context updated (read on demand by OpenCode — zero prompt cache bust!)
  useEffect(() => {
    void api.updateContext({
      unit_id: unit.summary.id,
      active_pane: pane,
      active_file: pane === "lab" ? "lab.py" : "notes.typ",
      cursor_line: cursorLineRef.current,
      revealed_folds: revealedFolds,
    })
  }, [unit.summary.id, pane, revealedFolds])

  const saveNotes = useCallback(async () => {
    try {
      await api.saveFile(unit.summary.id, "notes.typ", notesDraft)
      setDirtyNotes(false)
      await compileNow()
      toast.success("Saved notes.typ")
    } catch (e) {
      toast.error(`Save failed: ${String(e)}`)
    }
  }, [unit.summary.id, notesDraft, compileNow])

  const saveLab = useCallback(async () => {
    try {
      await api.saveFile(unit.summary.id, "lab.py", labDraft)
      setDirtyLab(false)
      toast.success("Saved lab.py")
    } catch (e) {
      toast.error(`Save failed: ${String(e)}`)
    }
  }, [unit.summary.id, labDraft])

  const executeLab = useCallback(async () => {
    setRunningLab(true)
    try {
      if (dirtyLab) {
        await api.saveFile(unit.summary.id, "lab.py", labDraft)
        setDirtyLab(false)
      }
      const res = await api.runLab(unit.summary.id)
      setLastRun(res)
      onRefresh()
      if (res.ok) {
        toast.success(`Lab passed (${res.checks.length} checks, ${res.duration_ms} ms)`)
      } else {
        toast.error(`Lab failed (exit ${res.exit_code})`)
      }
    } catch (e) {
      toast.error(`Lab error: ${String(e)}`)
    } finally {
      setRunningLab(false)
    }
  }, [dirtyLab, labDraft, unit.summary.id, onRefresh])

  const toggleFold = (idx: number) => {
    setRevealedFolds((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]))
  }

  const triggerHandoff = useCallback(
    async (mode: "advisor" | "challenge" | "zoom" | "widget") => {
      const sel = window.getSelection()?.toString().trim() || undefined
      try {
        const res = await api.handoff({
          mode,
          unit_id: unit.summary.id,
          selection: sel,
          emit_event: true,
        })
        await navigator.clipboard.writeText(res.prompt).catch(() => undefined)
        toast.success(
          res.emitted
            ? `Copied ${mode} handoff + emitted to eventsd`
            : `Copied ${mode} handoff prompt for OpenCode`,
        )
      } catch (e) {
        toast.error(`Handoff failed: ${String(e)}`)
      }
    },
    [unit.summary.id],
  )

  const handleStatus = async (status: MasteryStatus) => {
    try {
      await api.setStatus(unit.summary.id, status)
      onRefresh()
      toast.success(`Marked ${unit.summary.slug} as ${status}`)
    } catch (e) {
      toast.error(String(e))
    }
  }

  const handlePullArxiv = async () => {
    const id = arxivInput.trim()
    if (!id) return
    setPullingArxiv(true)
    try {
      const res = await api.pullArxiv(unit.summary.id, id)
      setArxivInput("")
      onRefresh()
      toast.success(`Pulled arXiv ${id} (${res.saved.length} items)`)
    } catch (e) {
      toast.error(`arXiv pull failed: ${String(e)}`)
    } finally {
      setPullingArxiv(false)
    }
  }

  // Unit-level keyboard shortcuts when not typing in an input or CodeMirror
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const inEditor =
        t?.tagName === "INPUT" ||
        t?.tagName === "TEXTAREA" ||
        t?.tagName === "SELECT" ||
        Boolean(t?.closest(".cm-editor"))
      if (inEditor || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === "e") {
        e.preventDefault()
        setSplitEditor((v) => !v)
      } else if (e.key === "1") {
        onPaneChange("monograph")
      } else if (e.key === "2") {
        onPaneChange("lab")
      } else if (e.key === "3") {
        onPaneChange("widgets")
      } else if (e.key === "4") {
        onPaneChange("sources")
      } else if (e.key === "a") {
        void triggerHandoff("advisor")
      } else if (e.key === "c") {
        void triggerHandoff("challenge")
      } else if (e.key === "z") {
        void triggerHandoff("zoom")
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onPaneChange, triggerHandoff])

  const labData = (lastRun?.data ?? {}) as Record<string, unknown>
  const passedCount = lastRun?.checks.filter((c) => c.passed).length ?? 0
  const totalCount = lastRun?.checks.length ?? 0

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Unit header */}
      <header
        className="flex flex-wrap items-center justify-between gap-3 border-b bg-[var(--surface)] px-5 py-3"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-mono-num text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
            <span>{unit.summary.track}</span>
            <span className="text-[var(--ink-muted)]">/ {unit.summary.slug}</span>
            {unit.summary.missing_prereqs.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] normal-case text-[var(--accent)]">
                <WarningCircle size={11} />
                prereq:{" "}
                {unit.summary.missing_prereqs.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSelectUnit(p)}
                    className="underline hover:opacity-80"
                  >
                    {p}
                  </button>
                ))}
              </span>
            )}
          </div>
          <h1 className="truncate font-display text-[20px] font-bold leading-snug text-[var(--ink)]">
            {unit.summary.title}
          </h1>
        </div>

        {/* Mastery state + OpenCode advisor handoff */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex overflow-hidden rounded-[3px] border bg-[var(--surface-raised)]"
            style={{ borderColor: "var(--border)" }}
          >
            {STATUSES.map((st) => {
              const active = unit.summary.status === st
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => void handleStatus(st)}
                  className={`px-2 py-1 font-mono-num text-[10.5px] transition-colors ${
                    active
                      ? "bg-[var(--ink)] text-[var(--canvas)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                  }`}
                >
                  {st}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => void triggerHandoff("advisor")}
            title="Copy cache-safe Roxy advisor prompt for OpenCode (key: a)"
            className="inline-flex items-center gap-1.5 rounded-[3px] border bg-[var(--surface-raised)] px-2.5 py-1 text-[11.5px] text-[var(--ink)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border)" }}
          >
            <Sparkle size={13} className="text-[var(--accent)]" />
            <span>advisor</span>
          </button>
          <button
            type="button"
            onClick={() => void triggerHandoff("challenge")}
            title="Ask OpenCode to break your derivation with a counterexample (key: c)"
            className="inline-flex items-center gap-1 rounded-[3px] border bg-[var(--surface-raised)] px-2.5 py-1 text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
            style={{ borderColor: "var(--border)" }}
          >
            <span>challenge me</span>
          </button>
        </div>
      </header>

      {/* Sub-navigation bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b bg-[var(--canvas)] px-5 py-1.5 text-[12px]"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1">
          {(
            [
              ["monograph", "1 monograph", BookOpenText],
              ["lab", `2 lab${totalCount > 0 ? ` (${passedCount}/${totalCount})` : ""}`, Flask],
              ["widgets", `3 widgets (${unit.widgets.length})`, Cube],
              ["sources", `4 papers (${unit.sources.length})`, FilePdf],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = pane === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => onPaneChange(id)}
                className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 font-mono-num text-[11px] ${
                  active
                    ? "bg-[var(--surface)] font-semibold text-[var(--ink)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 font-mono-num text-[11px]">
          {pane === "monograph" && (
            <>
              <button
                type="button"
                onClick={() => setSplitEditor((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 ${
                  splitEditor
                    ? "bg-[var(--ink)] text-[var(--canvas)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]"
                }`}
                style={{ borderColor: "var(--border)" }}
              >
                <Code size={12} />
                <span>{splitEditor ? "hide typst" : "edit typst (e)"}</span>
              </button>
              {dirtyNotes && (
                <button
                  type="button"
                  onClick={() => void saveNotes()}
                  className="inline-flex items-center gap-1 rounded-[3px] bg-[var(--accent)] px-2 py-0.5 text-white"
                >
                  <FloppyDisk size={12} />
                  <span>save</span>
                </button>
              )}
              <span className="text-[var(--ink-muted)]">
                {compiling ? "compiling…" : renderRes ? `${renderRes.compile_ms} ms` : ""}
              </span>
            </>
          )}
          {(pane === "lab" || (pane === "monograph" && splitEditor)) && (
            <button
              type="button"
              onClick={onToggleVim}
              className={`rounded-[3px] border px-2 py-0.5 ${
                vimMode ? "border-[var(--accent)] text-[var(--accent)]" : "text-[var(--ink-muted)]"
              }`}
              style={{ borderColor: vimMode ? "var(--accent)" : "var(--border)" }}
            >
              vim:{vimMode ? "on" : "off"}
            </button>
          )}
          {pane === "lab" && (
            <button
              type="button"
              disabled={runningLab}
              onClick={() => void executeLab()}
              className="inline-flex items-center gap-1 rounded-[3px] bg-[var(--accent)] px-2.5 py-0.5 text-white hover:opacity-90 disabled:opacity-50"
            >
              <Play size={12} weight="fill" />
              <span>{runningLab ? "running…" : "run lab (⌘↵)"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main content area */}
      <div className="flex-1 overflow-hidden">
        {pane === "monograph" && (
          <div className={`grid h-full ${splitEditor ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
            {splitEditor && (
              <div className="flex h-full flex-col border-r" style={{ borderColor: "var(--border)" }}>
                <div
                  className="flex items-center justify-between border-b bg-[var(--surface)] px-3 py-1 font-mono-num text-[10.5px] text-[var(--ink-muted)]"
                  style={{ borderColor: "var(--rule)" }}
                >
                  <span>notes.typ (Mod+S compile)</span>
                  {dirtyNotes && <span className="text-[var(--accent)]">unsaved</span>}
                </div>
                <div className="flex-1 overflow-hidden">
                  <CodeEditor
                    value={notesDraft}
                    language="typst"
                    vimMode={vimMode}
                    onChange={(v) => {
                      setNotesDraft(v)
                      setDirtyNotes(true)
                    }}
                    onSave={() => void saveNotes()}
                    onCursorLine={(l) => {
                      cursorLineRef.current = l
                    }}
                  />
                </div>
              </div>
            )}

            <div className="h-full overflow-y-auto px-6 py-5">
              <div className="mx-auto max-w-[820px] space-y-5">
                {/* Spoiler-protected fold unlock bar (Type 2 fun: locked by default) */}
                {unit.folds.length > 0 && (
                  <div
                    className="flex flex-wrap items-center gap-2 rounded-[4px] border bg-[var(--surface)] px-3 py-2"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <span className="font-mono-num text-[10.5px] uppercase tracking-wider text-[var(--ink-muted)]">
                      spoiler folds:
                    </span>
                    {unit.folds.map((f) => {
                      const open = revealedFolds.includes(f.index)
                      return (
                        <button
                          key={f.index}
                          type="button"
                          onClick={() => toggleFold(f.index)}
                          className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 font-mono-num text-[11px] ${
                            open
                              ? "border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]"
                              : "bg-[var(--surface-raised)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]"
                          }`}
                          style={{ borderColor: open ? "var(--ok)" : "var(--border)" }}
                        >
                          {open ? <LockKeyOpen size={11} /> : <LockKey size={11} />}
                          <span>
                            #{f.index} {f.label}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Compiled Typst SVG monograph */}
                {renderRes && !renderRes.ok && (
                  <pre
                    className="overflow-x-auto rounded-[4px] border p-3 font-mono-num text-[11.5px] text-[var(--err)]"
                    style={{ borderColor: "var(--err)", background: "var(--err-soft)" }}
                  >
                    {renderRes.error}
                  </pre>
                )}
                {renderRes?.ok && (
                  <div
                    className="roxy-typst-svg overflow-hidden rounded-[4px] border shadow-xs"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {renderRes.pages.map((svg) => (
                      <div
                        key={`${renderRes.hash}-${svg.length}-${svg.slice(0, 40)}`}
                        // biome-ignore lint/security/noDangerouslySetInnerHtml: local Typst compiler vector SVG output
                        dangerouslySetInnerHTML={{ __html: svg }}
                      />
                    ))}
                  </div>
                )}

                {/* Inline interactive widgets right below the monograph */}
                {unit.widgets.length > 0 && (
                  <div className="space-y-4 pt-2">
                    <div
                      className="flex items-center justify-between border-b pb-1.5"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <span className="font-mono-num text-[10.5px] uppercase tracking-wider text-[var(--ink-muted)]">
                        interactive widgets ({unit.widgets.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => void triggerHandoff("widget")}
                        className="font-mono-num text-[10.5px] text-[var(--accent)] hover:underline"
                      >
                        + ask advisor for custom widget
                      </button>
                    </div>
                    {unit.widgets.map((w) => {
                      const raw = widgetContents[w.name]
                      if (!raw) return null
                      return w.kind === "structured" ? (
                        <StructuredWidget key={w.name} rawJson={raw} dark={dark} />
                      ) : (
                        <FreeformWidget
                          key={w.name}
                          title={w.title}
                          rawHtml={raw}
                          dark={dark}
                          labData={labData}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {pane === "lab" && (
          <div className="grid h-full grid-cols-1 lg:grid-cols-2">
            <div className="flex h-full flex-col border-r" style={{ borderColor: "var(--border)" }}>
              <div
                className="flex items-center justify-between border-b bg-[var(--surface)] px-3 py-1 font-mono-num text-[10.5px] text-[var(--ink-muted)]"
                style={{ borderColor: "var(--rule)" }}
              >
                <span>lab.py (uv run · Mod+Enter to verify)</span>
                {dirtyLab && (
                  <button
                    type="button"
                    onClick={() => void saveLab()}
                    className="text-[var(--accent)] hover:underline"
                  >
                    save (Mod+S)
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <CodeEditor
                  value={labDraft}
                  language="python"
                  vimMode={vimMode}
                  onChange={(v) => {
                    setLabDraft(v)
                    setDirtyLab(true)
                  }}
                  onSave={() => void saveLab()}
                  onRun={() => void executeLab()}
                  onCursorLine={(l) => {
                    cursorLineRef.current = l
                  }}
                />
              </div>
            </div>

            <div className="h-full overflow-y-auto p-5">
              {!lastRun ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                  <p className="font-serif-reading text-[14px] text-[var(--ink-muted)]">
                    Run <code className="font-mono-num text-[12px] text-[var(--ink)]">lab.py</code> to verify
                    your derivations against numerical &amp; property checks.
                  </p>
                  <button
                    type="button"
                    onClick={() => void executeLab()}
                    className="rounded-[3px] bg-[var(--accent)] px-3 py-1 font-mono-num text-[11.5px] text-white"
                  >
                    run lab now
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono-num text-[12px] font-semibold ${
                        lastRun.ok ? "text-[var(--ok)]" : "text-[var(--err)]"
                      }`}
                    >
                      {lastRun.ok ? (
                        <CheckCircle size={15} weight="fill" />
                      ) : (
                        <XCircle size={15} weight="fill" />
                      )}
                      {lastRun.ok ? "ALL CHECKS PASSED" : `FAILED (exit ${lastRun.exit_code})`}
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                      {lastRun.duration_ms} ms
                    </span>
                  </div>

                  {/* Verification checks */}
                  {lastRun.checks.length > 0 && (
                    <div className="space-y-1.5">
                      {lastRun.checks.map((c) => (
                        <div
                          key={c.name}
                          className="flex items-start justify-between gap-3 rounded-[3px] border px-3 py-2 font-mono-num text-[11.5px]"
                          style={{
                            borderColor: c.passed ? "var(--ok)" : "var(--err)",
                            background: c.passed ? "var(--ok-soft)" : "var(--err-soft)",
                          }}
                        >
                          <div className="flex items-center gap-2">
                            {c.passed ? (
                              <CheckCircle size={14} className="shrink-0 text-[var(--ok)]" />
                            ) : (
                              <XCircle size={14} className="shrink-0 text-[var(--err)]" />
                            )}
                            <span className="font-semibold text-[var(--ink)]">{c.name}</span>
                          </div>
                          {c.detail && <span className="text-[var(--ink-secondary)]">{c.detail}</span>}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Saved output figures */}
                  {lastRun.artifacts.length > 0 && (
                    <div className="space-y-2">
                      {lastRun.artifacts
                        .filter((a) => /\.(png|svg|jpg|webp)$/i.test(a))
                        .map((a) => (
                          <img
                            key={a}
                            src={`${api.assetUrl(unit.summary.id, a)}?t=${encodeURIComponent(lastRun.ran_at)}`}
                            alt={a}
                            className="w-full rounded-[3px] border"
                            style={{ borderColor: "var(--border)" }}
                          />
                        ))}
                    </div>
                  )}

                  {lastRun.stdout.trim() && (
                    <div>
                      <div className="mb-1 font-mono-num text-[10.5px] uppercase text-[var(--ink-muted)]">
                        stdout
                      </div>
                      <pre
                        className="overflow-x-auto rounded-[3px] border bg-[var(--surface)] p-3 font-mono-num text-[11.5px] text-[var(--ink)]"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {lastRun.stdout}
                      </pre>
                    </div>
                  )}

                  {lastRun.stderr.trim() && (
                    <div>
                      <div className="mb-1 font-mono-num text-[10.5px] uppercase text-[var(--err)]">
                        stderr
                      </div>
                      <pre
                        className="overflow-x-auto rounded-[3px] border p-3 font-mono-num text-[11.5px] text-[var(--err)]"
                        style={{ borderColor: "var(--err)", background: "var(--err-soft)" }}
                      >
                        {lastRun.stderr}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {pane === "widgets" && (
          <div className="h-full overflow-y-auto p-6">
            <div className="mx-auto max-w-[960px] space-y-5">
              {unit.widgets.length === 0 ? (
                <div
                  className="rounded-[4px] border bg-[var(--surface)] p-6 text-center"
                  style={{ borderColor: "var(--border)" }}
                >
                  <p className="font-serif-reading text-[14px] text-[var(--ink-muted)]">
                    No widgets in <code className="font-mono-num text-[12px]">widgets/</code> yet. Drop a
                    structured <code className="font-mono-num text-[12px]">*.json</code> spec or a bespoke{" "}
                    <code className="font-mono-num text-[12px]">*.html</code> visualization, or ask OpenCode
                    to craft one.
                  </p>
                </div>
              ) : (
                unit.widgets.map((w) => {
                  const raw = widgetContents[w.name]
                  if (!raw) return null
                  return w.kind === "structured" ? (
                    <StructuredWidget key={w.name} rawJson={raw} dark={dark} />
                  ) : (
                    <FreeformWidget
                      key={w.name}
                      title={w.title}
                      rawHtml={raw}
                      dark={dark}
                      labData={labData}
                    />
                  )
                })
              )}
            </div>
          </div>
        )}

        {pane === "sources" && (
          <div className="flex h-full flex-col overflow-hidden">
            <div
              className="flex flex-wrap items-center gap-2 border-b bg-[var(--surface)] px-5 py-2.5"
              style={{ borderColor: "var(--border)" }}
            >
              <input
                type="text"
                value={arxivInput}
                onChange={(e) => setArxivInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handlePullArxiv()
                }}
                placeholder="Pull arXiv paper (e.g. 2412.19437 or arxiv URL)…"
                className="min-w-[260px] flex-1 rounded-[3px] border bg-[var(--canvas)] px-2.5 py-1 font-mono-num text-[11.5px] text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                style={{ borderColor: "var(--border)" }}
              />
              <button
                type="button"
                disabled={pullingArxiv}
                onClick={() => void handlePullArxiv()}
                className="rounded-[3px] bg-[var(--ink)] px-3 py-1 font-mono-num text-[11px] text-[var(--canvas)] hover:opacity-90 disabled:opacity-50"
              >
                {pullingArxiv ? "pulling…" : "fetch pdf + tex"}
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[240px_1fr]">
              <aside
                className="overflow-y-auto border-r bg-[var(--surface)] p-2"
                style={{ borderColor: "var(--border)" }}
              >
                {unit.sources.length === 0 ? (
                  <p className="p-2 text-[11.5px] text-[var(--ink-muted)]">
                    No pulled papers yet. Paste an arXiv ID above to fetch PDF + `.tex` source locally.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {unit.sources.map((s) => (
                      <button
                        key={s.relpath}
                        type="button"
                        onClick={() => setActiveSource(s.relpath)}
                        className={`block w-full truncate rounded-[3px] px-2.5 py-1.5 text-left font-mono-num text-[11px] ${
                          activeSource === s.relpath
                            ? "bg-[var(--ink)] text-[var(--canvas)]"
                            : "text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]"
                        }`}
                      >
                        [{s.kind}] {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </aside>
              <div className="h-full overflow-auto bg-[var(--canvas)]">
                {!activeSource ? (
                  <div className="flex h-full items-center justify-center text-[12px] text-[var(--ink-muted)]">
                    Select a PDF or `.tex` source file to inspect.
                  </div>
                ) : activeSource.endsWith(".pdf") ? (
                  <iframe
                    title={activeSource}
                    src={api.assetUrl(unit.summary.id, activeSource)}
                    className="h-full w-full border-0"
                  />
                ) : (
                  <pre className="p-5 font-mono-num text-[11.5px] leading-relaxed text-[var(--ink)]">
                    {sourceText ?? "loading…"}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
