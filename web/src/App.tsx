import { Compass, MagnifyingGlass, Moon, SidebarSimple, Sun } from "@phosphor-icons/react"
import { Command } from "cmdk"
import { parseAsString, useQueryState } from "nuqs"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Toaster, toast } from "sonner"
import { api, type FrontierGraph, type MasteryStatus, type UnitDetail } from "./api"
import { FrontierGraphView } from "./components/FrontierGraphView"
import { type UnitPane, UnitStudio } from "./components/UnitStudio"

const STATUS_DOT: Record<MasteryStatus, string> = {
  proven: "var(--ok)",
  exercised: "var(--blue)",
  reading: "var(--accent)",
  unseen: "var(--border)",
}

export function App() {
  const [unitId, setUnitId] = useQueryState("unit", parseAsString.withDefault(""))
  const [view, setView] = useQueryState("view", parseAsString.withDefault("studio"))
  const [paneParam, setPaneParam] = useQueryState("pane", parseAsString.withDefault("monograph"))

  const [graph, setGraph] = useState<FrontierGraph | null>(null)
  const [detail, setDetail] = useState<UnitDetail | null>(null)
  const [railOpen, setRailOpen] = useState(true)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [vimMode, setVimMode] = useState(true)
  const [filter, setFilter] = useState("")
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem("roxy-theme")
    if (saved === "dark") return true
    if (saved === "light") return false
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  })

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    localStorage.setItem("roxy-theme", dark ? "dark" : "light")
  }, [dark])

  const loadFrontier = useCallback(async () => {
    try {
      const g = await api.getFrontier()
      setGraph(g)
      if (!unitId && g.units.length > 0) {
        void setUnitId(g.units[0].id)
      }
    } catch (e) {
      toast.error(`Cannot reach roxyd: ${String(e)}`)
    }
  }, [unitId, setUnitId])

  const loadDetail = useCallback(async (id: string) => {
    if (!id) return
    try {
      const d = await api.getUnit(id)
      setDetail(d)
    } catch {
      // unit may have moved or been deleted
    }
  }, [])

  useEffect(() => {
    void loadFrontier()
  }, [loadFrontier])

  useEffect(() => {
    if (unitId) void loadDetail(unitId)
  }, [unitId, loadDetail])

  // Live SSE auto-reload when OpenCode or Helix edits files on disk
  useEffect(() => {
    const es = new EventSource("/api/events")
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { type: string; unit_id?: string }
        if (msg.type === "workspace_changed" || msg.type === "lab_finished") {
          void loadFrontier()
          if (!msg.unit_id || msg.unit_id === unitId) {
            if (unitId) void loadDetail(unitId)
          }
        }
      } catch {
        // ignore malformed keepalive
      }
    }
    return () => es.close()
  }, [loadFrontier, loadDetail, unitId])

  // Global keyboard shortcuts (Cmd+K palette, `[` rail, `f` frontier, `t` theme)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setCmdOpen((v) => !v)
        return
      }
      const target = e.target as HTMLElement | null
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        Boolean(target?.closest(".cm-editor"))
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === "[") {
        setRailOpen((v) => !v)
      } else if (e.key === "f") {
        void setView(view === "frontier" ? "studio" : "frontier")
      } else if (e.key === "t") {
        setDark((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [view, setView])

  const filteredUnits = useMemo(() => {
    if (!graph) return []
    const q = filter.trim().toLowerCase()
    if (!q) return graph.units
    return graph.units.filter(
      (u) =>
        u.id.toLowerCase().includes(q) ||
        u.title.toLowerCase().includes(q) ||
        u.tags.some((t) => t.toLowerCase().includes(q)),
    )
  }, [graph, filter])

  const pane: UnitPane =
    paneParam === "lab" || paneParam === "widgets" || paneParam === "sources" ? paneParam : "monograph"

  const selectUnit = (id: string) => {
    void setUnitId(id)
    void setView("studio")
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--canvas)] text-[var(--ink)]">
      <Toaster position="bottom-right" theme={dark ? "dark" : "light"} />

      {/* Top chrome bar */}
      <div
        className="flex h-10 shrink-0 items-center justify-between border-b bg-[var(--surface)] px-3"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            title="Toggle unit rail ([)"
            className="relative rounded-[3px] p-1 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] hitbox hitbox-1"
          >
            <SidebarSimple size={15} />
          </button>
          <span className="font-display text-[15px] font-extrabold tracking-tight text-[var(--ink)]">
            roxy
          </span>
          <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">studio</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void setView(view === "frontier" ? "studio" : "frontier")}
            className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-0.5 font-mono-num text-[11px] ${
              view === "frontier"
                ? "bg-[var(--ink)] text-[var(--canvas)]"
                : "bg-[var(--surface-raised)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
            }`}
            style={{ borderColor: "var(--border)" }}
          >
            <Compass size={13} />
            <span>frontier (f)</span>
          </button>

          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[3px] border bg-[var(--surface-raised)] px-2.5 py-0.5 font-mono-num text-[11px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
            style={{ borderColor: "var(--border)" }}
          >
            <MagnifyingGlass size={12} />
            <span>jump</span>
            <kbd className="text-[10px]">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setDark((v) => !v)}
            title="Toggle archival light / dark theme (t)"
            className="relative rounded-[3px] p-1 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] hitbox hitbox-1"
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>

      {/* Main body: Left Frontier Rail + Studio / Frontier DAG */}
      <div className="flex flex-1 overflow-hidden">
        {railOpen && (
          <aside
            className="flex w-[264px] shrink-0 flex-col border-r bg-[var(--surface)]"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="border-b p-2" style={{ borderColor: "var(--rule)" }}>
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="filter units & tags…"
                className="w-full rounded-[3px] border bg-[var(--canvas)] px-2 py-1 font-mono-num text-[11px] text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                style={{ borderColor: "var(--border)" }}
              />
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-4">
              {graph?.tracks.map((tr) => {
                const items = filteredUnits.filter((u) => u.track === tr.id)
                if (items.length === 0) return null
                return (
                  <div key={tr.id}>
                    <div className="mb-1 px-1.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      {tr.title}
                    </div>
                    <div className="space-y-0.5">
                      {items.map((u) => {
                        const active = view === "studio" && u.id === unitId
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => selectUnit(u.id)}
                            className={`flex w-full items-start gap-2 rounded-[3px] px-2 py-1.5 text-left transition-colors ${
                              active
                                ? "bg-[var(--surface-raised)] font-medium text-[var(--ink)] shadow-2xs"
                                : "text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                            }`}
                          >
                            <span
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                              style={{ background: STATUS_DOT[u.status] }}
                              title={u.status}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12px] leading-snug">{u.title}</div>
                              <div className="flex items-center gap-2 font-mono-num text-[10px] text-[var(--ink-muted)]">
                                <span>{u.status}</span>
                                {u.checks_total > 0 && (
                                  <span>
                                    {u.checks_passed}/{u.checks_total}✓
                                  </span>
                                )}
                                {u.widget_count > 0 && <span>{u.widget_count}w</span>}
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>

            <div
              className="border-t px-3 py-2 font-mono-num text-[10px] text-[var(--ink-muted)]"
              style={{ borderColor: "var(--rule)" }}
            >
              {graph ? `${graph.units.length} units · ${graph.counts.proven ?? 0} proven` : "loading…"}
            </div>
          </aside>
        )}

        <main className="flex-1 overflow-hidden">
          {view === "frontier" && graph ? (
            <FrontierGraphView graph={graph} activeUnitId={unitId || null} onSelectUnit={selectUnit} />
          ) : detail ? (
            <UnitStudio
              unit={detail}
              pane={pane}
              onPaneChange={(p) => void setPaneParam(p)}
              dark={dark}
              vimMode={vimMode}
              onToggleVim={() => setVimMode((v) => !v)}
              onRefresh={() => {
                void loadFrontier()
                if (unitId) void loadDetail(unitId)
              }}
              onSelectUnit={selectUnit}
            />
          ) : (
            <div className="flex h-full items-center justify-center font-serif-reading text-[14px] text-[var(--ink-muted)]">
              Select a unit from the frontier rail to begin.
            </div>
          )}
        </main>
      </div>

      {/* Cmd+K Command Palette */}
      {cmdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-24"
          onClick={() => setCmdOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setCmdOpen(false)
          }}
        >
          <div
            role="document"
            className="w-full max-w-[520px] overflow-hidden rounded-[6px] border bg-[var(--surface-raised)] shadow-xl"
            style={{ borderColor: "var(--border)" }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Command label="Roxy command palette">
              <Command.Input
                autoFocus
                placeholder="Jump to unit, toggle frontier, switch theme…"
                className="w-full border-b bg-transparent px-4 py-3 font-mono-num text-[12.5px] text-[var(--ink)] outline-none"
                style={{ borderColor: "var(--rule)" }}
              />
              <Command.List className="max-h-[320px] overflow-y-auto p-2">
                <Command.Empty className="p-4 text-center text-[12px] text-[var(--ink-muted)]">
                  No matches.
                </Command.Empty>
                <Command.Group heading="Units" className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                  {graph?.units.map((u) => (
                    <Command.Item
                      key={u.id}
                      value={`${u.id} ${u.title} ${u.tags.join(" ")}`}
                      onSelect={() => {
                        selectUnit(u.id)
                        setCmdOpen(false)
                      }}
                      className="flex cursor-pointer items-center justify-between rounded-[3px] px-3 py-2 font-sans text-[12.5px] text-[var(--ink)] aria-selected:bg-[var(--surface-hover)]"
                    >
                      <span>{u.title}</span>
                      <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                        {u.track} · {u.status}
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group
                  heading="Actions"
                  className="mt-2 font-mono-num text-[10px] text-[var(--ink-muted)]"
                >
                  <Command.Item
                    onSelect={() => {
                      void setView("frontier")
                      setCmdOpen(false)
                    }}
                    className="cursor-pointer rounded-[3px] px-3 py-2 font-sans text-[12.5px] text-[var(--ink)] aria-selected:bg-[var(--surface-hover)]"
                  >
                    Open Knowledge Frontier Graph
                  </Command.Item>
                  <Command.Item
                    onSelect={() => {
                      setDark((v) => !v)
                      setCmdOpen(false)
                    }}
                    className="cursor-pointer rounded-[3px] px-3 py-2 font-sans text-[12.5px] text-[var(--ink)] aria-selected:bg-[var(--surface-hover)]"
                  >
                    Toggle Light / Dark Theme
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </div>
        </div>
      )}
    </div>
  )
}
