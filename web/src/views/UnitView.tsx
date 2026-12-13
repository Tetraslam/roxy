import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { DocView, placedWidgets, type Section } from "../doc/DocView"
import { api, type Frontier, type UnitDetail } from "../lib/api"
import { parseDiagnostics } from "../lib/diagnostics"
import { useKeys } from "../lib/keys"
import { setPref, usePref } from "../lib/prefs"
import { invalidate, keys, prefetch, useQuery } from "../lib/query"
import { go, hrefFor, PANES, type Pane, type Route, setPane } from "../lib/router"
import { getOpenFolds, reportFocus, runLab, useLabState } from "../lib/session"
import { duration, useAgo } from "../lib/time"
import { flipTheme } from "../ui/actions"
import { Kbd, MasteryMark, MOD } from "../ui/bits"
import { CheckList } from "../ui/CheckList"
import { palette } from "../ui/paletteStore"
import { WidgetFigure } from "../widgets/WidgetFigure"

// The editors are the heavy part; they load after the page and stay warm.
const loadPanes = () => import("../panes")
const SourcePane = lazy(() => loadPanes().then((m) => ({ default: m.SourcePane })))
const LabPane = lazy(() => loadPanes().then((m) => ({ default: m.LabPane })))
const PapersPane = lazy(() => loadPanes().then((m) => ({ default: m.PapersPane })))
if (typeof window !== "undefined") {
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 600))
  idle(() => void loadPanes())
}

const PANE_KEY: Record<Pane, string> = { lab: "l", papers: "p", source: "e" }
const PANE_LABEL: Record<Pane, string> = { lab: "lab", papers: "papers", source: "edit" }

type Props = {
  route: Route
  frontier: Frontier | undefined
  unit: UnitDetail | undefined
  error: Error | undefined
}

export function UnitView({ route, frontier, unit, error }: Props) {
  const unitId = route.unitId as string
  const doc = useQuery(keys.doc(unitId), () => api.doc(unitId))
  const scroller = useRef<HTMLElement | null>(null)
  const [sections, setSections] = useState<Section[]>([])
  const [active, setActive] = useState<string | null>(null)
  const split = Number(usePref("split")) || 0.5

  // Keep visited companion panes mounted for the current unit so PDF scroll/zoom,
  // editor undo history, and lab tray state survive tab switches and Esc closes with 0ms reload.
  const [visitedPanes, setVisitedPanes] = useState<Pane[]>([])
  const [paneItems, setPaneItems] = useState<
    Partial<Record<Pane, { item: string | null; line: number | null }>>
  >({})
  useEffect(() => {
    void unitId
    setVisitedPanes([])
    setPaneItems({})
  }, [unitId])
  useEffect(() => {
    if (!route.pane) return
    const p = route.pane
    setVisitedPanes((prev) => (prev.includes(p) ? prev : [...prev, p]))
    setPaneItems((prev) => ({
      ...prev,
      [p]: {
        item: route.item ?? prev[p]?.item ?? null,
        line: route.line ?? prev[p]?.line ?? null,
      },
    }))
  }, [route.pane, route.item, route.line])

  const shownPane = route.pane
  const closing = !route.pane && visitedPanes.length > 0

  const order = frontier?.units.map((u) => u.id) ?? []
  const at = order.indexOf(unitId)
  const prev = at > 0 ? order[at - 1] : null
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null

  useEffect(() => {
    setPref("last", unitId)
    document.title = unit ? `${unit.summary.title} · roxy` : "roxy"
  }, [unitId, unit])

  useEffect(() => {
    reportFocus({ unit_id: unitId, active_pane: route.pane ?? "notes", revealed_folds: getOpenFolds(unitId) })
  }, [unitId, route.pane])

  // The units on either side are one key away.
  useEffect(() => {
    for (const id of [prev, next]) {
      if (!id) continue
      prefetch(keys.unit(id), () => api.unit(id))
      prefetch(keys.doc(id), () => api.doc(id))
    }
  }, [prev, next])

  // Come back to where I was in this unit, once its text is actually on the page.
  const restored = useRef<string | null>(null)
  const [rendered, setRendered] = useState(false)
  const onSections = useCallback((next: Section[]) => {
    setSections(next)
    setRendered(true)
  }, [])
  useLayoutEffect(() => {
    if (!rendered || restored.current === unitId || !scroller.current) return
    restored.current = unitId
    scroller.current.scrollTop = Number(sessionStorage.getItem(`roxy.scroll.${unitId}`)) || 0
    // Take the keyboard for scrolling, unless an editor already has it.
    if (document.activeElement === document.body) scroller.current.focus({ preventScroll: true })
  }, [rendered, unitId])

  const onScroll = useCallback(() => {
    const el = scroller.current
    if (!el) return
    // Only remember positions from after the saved one was put back.
    if (restored.current === unitId)
      sessionStorage.setItem(`roxy.scroll.${unitId}`, String(Math.round(el.scrollTop)))
    const top = el.getBoundingClientRect().top + 140
    let current: string | null = null
    for (const h of el.querySelectorAll<HTMLElement>(".doc > h2, .doc > h3")) {
      if (h.getBoundingClientRect().top <= top) current = h.id
      else break
    }
    setActive(current)
  }, [unitId])

  // biome-ignore lint/correctness/useExhaustiveDependencies: recompute once the headings exist
  useEffect(onScroll, [sections, onScroll])

  const jump = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" })
  }

  const stepFold = (dir: 1 | -1) => {
    const heads = Array.from(scroller.current?.querySelectorAll<HTMLElement>(".rx-fold-head") ?? [])
    if (heads.length === 0) return
    const i = heads.indexOf(document.activeElement as HTMLElement)
    let target: HTMLElement | undefined
    if (i >= 0) target = heads[i + dir]
    else {
      const top = (scroller.current?.getBoundingClientRect().top ?? 0) + 8
      target =
        dir === 1
          ? (heads.find((h) => h.getBoundingClientRect().top >= top) ?? heads[0])
          : [...heads].reverse().find((h) => h.getBoundingClientRect().top < top)
    }
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: "center", behavior: "smooth" })
  }

  const togglePane = (p: Pane) => setPane(route.pane === p ? null : p)
  const closePane = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setPane(null)
    scroller.current?.focus({ preventScroll: true })
  }
  const scrollBy = (dy: number) => scroller.current?.scrollBy({ top: dy })

  useKeys({
    e: () => togglePane("source"),
    l: () => togglePane("lab"),
    p: () => togglePane("papers"),
    i: () => {
      if (route.pane === "lab" || route.pane === "source") {
        document.querySelector<HTMLElement>(".companion .cm-content")?.focus()
      }
    },
    Escape: () => route.pane && closePane(),
    "mod+escape": () => route.pane && closePane(),
    "mod+\\": () => route.pane && closePane(),
    r: () => unit?.summary.has_lab && void runLab(unitId),
    a: () => palette.open("ask"),
    c: () => palette.open("chat"),
    s: () => palette.open("status"),
    t: flipTheme,
    "?": () => palette.open(),
    j: () => scrollBy(90),
    k: () => scrollBy(-90),
    d: () => scrollBy((scroller.current?.clientHeight ?? 600) * 0.6),
    u: () => scrollBy(-(scroller.current?.clientHeight ?? 600) * 0.6),
    "g g": () => scroller.current?.scrollTo({ top: 0 }),
    G: () => scroller.current?.scrollTo({ top: scroller.current.scrollHeight }),
    "g f": () => go(null),
    n: () => stepFold(1),
    N: () => stepFold(-1),
    "[": () => prev && go(prev),
    "]": () => next && go(next),
    "mod+j": () => {
      const inPane = document.activeElement?.closest(".companion")
      if (inPane || !route.pane) scroller.current?.focus({ preventScroll: true })
      else
        document
          .querySelector<HTMLElement>(".companion .cm-content, .companion button, .companion input")
          ?.focus()
    },
  })

  // Live OpenCode session indicator (polled quietly while page is visible)
  const oc = useQuery("opencode.sessions", () => api.opencodeSessions())
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) invalidate("opencode.sessions")
    }, 5000)
    return () => window.clearInterval(id)
  }, [])

  const placed = useMemo(() => placedWidgets(doc.data?.html ?? ""), [doc.data?.html])
  const loose = doc.data?.ok && unit ? unit.widgets.filter((w) => !placed.has(w.name)) : []
  const labData = unit?.last_run?.data ?? EMPTY
  const track = frontier?.tracks.find((t) => t.id === unit?.summary.track)
  const compileErrors = doc.data && !doc.data.ok ? parseDiagnostics(doc.data.error ?? "") : []

  return (
    <div className="unit">
      <header className="bar">
        <nav className="crumbs" aria-label="where">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault()
              go(null)
            }}
          >
            roxy
          </a>
          {track && <span className="crumb-track">{track.title}</span>}
          {unit && <span className="crumb-here">{unit.summary.title}</span>}
        </nav>
        {unit && (
          <div className="bar-right">
            <div className="bar-tools">
              <LabBarButton unit={unit} active={route.pane === "lab"} onToggle={() => togglePane("lab")} />
              <button
                type="button"
                className="bar-btn"
                aria-pressed={route.pane === "papers"}
                onClick={() => togglePane("papers")}
                title="papers & sources (p)"
              >
                papers
                {unit.sources.filter((s) => s.kind === "pdf").length > 0 && (
                  <span className="bar-quiet num">{unit.sources.filter((s) => s.kind === "pdf").length}</span>
                )}
              </button>
              <button
                type="button"
                className="bar-btn"
                aria-pressed={route.pane === "source"}
                onClick={() => togglePane("source")}
                title="edit typst, config, and widgets (e)"
              >
                edit
              </button>
            </div>
            <span className="bar-div" aria-hidden="true" />
            <button
              type="button"
              className="bar-btn bar-chat"
              onClick={() => palette.open("chat")}
              title="attached opencode session (c to switch, a to send)"
            >
              <span
                className="bar-dot"
                data-state={
                  oc.data?.attached_active ? "running" : oc.data?.attached.session_id ? "attached" : "idle"
                }
              />
              <span className="bar-chat-label">
                {oc.data?.attached.session_title
                  ? oc.data.attached.session_title
                  : oc.data?.attached.session_id
                    ? oc.data.attached.session_id.slice(0, 14)
                    : "attach chat"}
              </span>
            </button>
            <button
              type="button"
              className="bar-btn"
              onClick={() => palette.open("status")}
              title="set mastery status (s)"
            >
              <MasteryMark status={unit.summary.status} />
              {unit.summary.status}
            </button>
            <button type="button" className="bar-btn" onClick={() => palette.open()} title="command palette">
              <Kbd>{MOD}K</Kbd>
            </button>
          </div>
        )}
      </header>

      <div className="desk" style={{ "--split": split } as React.CSSProperties}>
        <main className="reader" data-reader ref={scroller} tabIndex={-1} onScroll={onScroll}>
          {error && !unit ? (
            <div className="reader-msg">
              <p>there's no unit at {unitId}.</p>
              <a href="/">back to the frontier</a>
            </div>
          ) : (
            <div className="reader-grid">
              <nav className="toc" aria-label="sections">
                {sections.length > 1 && (
                  <ol>
                    {sections.map((s) => (
                      <li key={s.id} data-level={s.level}>
                        <a
                          href={`#${s.id}`}
                          aria-current={active === s.id ? "location" : undefined}
                          onClick={(e) => {
                            e.preventDefault()
                            jump(s.id)
                          }}
                        >
                          {s.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </nav>
              <div className="reader-text">
                {doc.data && unit && (
                  <DocView
                    key={unitId}
                    unitId={unitId}
                    doc={doc.data}
                    widgets={unit.widgets}
                    attempts={unit.attempts}
                    labData={labData}
                    onSections={onSections}
                    onOpenWidget={(name) => setPane("source", `widgets/${name}`)}
                  />
                )}
                {doc.error && !doc.data && (
                  <p className="reader-msg is-bad">roxyd couldn't render this unit. {doc.error.message}</p>
                )}
                {doc.data && !doc.data.ok && sections.length === 0 && (
                  <p className="reader-msg">
                    notes.typ doesn't compile yet, so there's nothing to show. the errors are below.
                  </p>
                )}
                {loose.length > 0 && unit && (
                  <section className="apparatus">
                    <h2>not placed in the text</h2>
                    <p className="apparatus-note">
                      these live in widgets/ but notes.typ doesn't place them. <code>#widget("name")</code>{" "}
                      puts one in the flow.
                    </p>
                    {loose.map((w) => (
                      <WidgetFigure
                        key={w.name}
                        unitId={unitId}
                        widget={w}
                        labData={labData}
                        onOpenSource={() => setPane("source", `widgets/${w.name}`)}
                      />
                    ))}
                  </section>
                )}
                {unit && doc.data?.ok && <Checks unit={unit} />}
                {unit && doc.data?.ok && (
                  <nav className="pager" aria-label="units">
                    {prev ? <UnitLink id={prev} frontier={frontier} label="previous" k="[" /> : <span />}
                    {next ? <UnitLink id={next} frontier={frontier} label="next" k="]" /> : <span />}
                  </nav>
                )}
              </div>
            </div>
          )}
          {compileErrors.length > 0 && shownPane !== "source" && (
            <div className="compile-error" role="alert">
              <b>notes.typ doesn't compile. showing the last version that did.</b>
              {compileErrors.slice(0, 3).map((e) => (
                <button
                  key={`${e.where}${e.message}`}
                  type="button"
                  onClick={() => setPane("source", "notes.typ", e.line)}
                >
                  <span className="num">{e.where}</span> {e.message}
                </button>
              ))}
            </div>
          )}
        </main>

        {visitedPanes.length > 0 && unit && (
          <>
            {shownPane && <Splitter split={split} />}
            <aside
              className="companion"
              aria-label={shownPane ?? "companion"}
              data-closing={closing || undefined}
              inert={closing}
            >
              <div className="pane-tabs" role="tablist">
                {PANES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="tab"
                    aria-selected={shownPane === p}
                    onClick={() => setPane(p, paneItems[p]?.item ?? null)}
                  >
                    {PANE_LABEL[p]}
                    <Kbd>{PANE_KEY[p]}</Kbd>
                  </button>
                ))}
                <button type="button" className="pane-close" onClick={closePane}>
                  close <Kbd>esc</Kbd>
                </button>
              </div>
              <Suspense fallback={null}>
                {visitedPanes.includes("source") && (
                  <div className="pane-slot" data-active={shownPane === "source" || undefined}>
                    <SourcePane
                      unit={unit}
                      doc={doc.data}
                      item={shownPane === "source" ? route.item : (paneItems.source?.item ?? null)}
                      line={shownPane === "source" ? route.line : (paneItems.source?.line ?? null)}
                    />
                  </div>
                )}
                {visitedPanes.includes("lab") && (
                  <div className="pane-slot" data-active={shownPane === "lab" || undefined}>
                    <LabPane unit={unit} />
                  </div>
                )}
                {visitedPanes.includes("papers") && (
                  <div className="pane-slot" data-active={shownPane === "papers" || undefined}>
                    <PapersPane
                      unit={unit}
                      item={shownPane === "papers" ? route.item : (paneItems.papers?.item ?? null)}
                    />
                  </div>
                )}
              </Suspense>
            </aside>
          </>
        )}
      </div>
    </div>
  )
}

const EMPTY: Record<string, unknown> = {}

function LabBarButton({
  unit,
  active,
  onToggle,
}: {
  unit: UnitDetail
  active: boolean
  onToggle: () => void
}) {
  const lab = useLabState(unit.summary.id)
  const run = unit.last_run
  let count: string | null = null
  let bad = false
  if (lab.running) count = "…"
  else if (run && run.checks.length > 0) {
    const passed = run.checks.filter((c) => c.passed).length
    bad = !run.ok
    count = `${passed}/${run.checks.length}`
  } else if (run && !run.ok) {
    bad = true
    count = "err"
  }
  return (
    <button
      type="button"
      className="bar-btn"
      aria-pressed={active}
      onClick={onToggle}
      title="open lab & checks (l)"
    >
      <span>lab</span>
      {count && <span className={`num ${bad ? "is-bad" : "bar-quiet"}`}>{count}</span>}
    </button>
  )
}

/** The unit's verification, in the document's own voice, at its end. */
function Checks({ unit }: { unit: UnitDetail }) {
  const id = unit.summary.id
  const lab = useLabState(id)
  const run = unit.last_run ?? null
  const when = useAgo(run?.ran_at)
  if (!unit.summary.has_lab) return null
  return (
    <section className="apparatus">
      <h2>checks</h2>
      <p className="apparatus-note">
        {lab.running
          ? "running lab.py"
          : run
            ? `lab.py ran ${when} in ${duration(run.duration_ms)}${run.exit_code !== 0 ? ` and exited ${run.exit_code}` : ""}.`
            : "lab.py hasn't been run."}{" "}
        <button type="button" className="link" disabled={lab.running} onClick={() => void runLab(id)}>
          run it <Kbd>r</Kbd>
        </button>
      </p>
      <CheckList run={run} error={lab.error} />
    </section>
  )
}

function UnitLink({
  id,
  frontier,
  label,
  k,
}: {
  id: string
  frontier: Frontier | undefined
  label: string
  k: string
}) {
  const u = frontier?.units.find((x) => x.id === id)
  return (
    <a
      href={hrefFor({ unitId: id })}
      data-dir={label}
      onClick={(e) => {
        e.preventDefault()
        go(id)
      }}
    >
      <span className="pager-label">
        {label} <Kbd>{k}</Kbd>
      </span>
      <span className="pager-title">{u?.title ?? id}</span>
    </a>
  )
}

function Splitter({ split }: { split: number }) {
  const set = (v: number) => setPref("split", String(Math.min(0.7, Math.max(0.3, v)).toFixed(3)))
  return (
    // biome-ignore lint/a11y/useSemanticElements: a draggable pane divider, not a thematic break
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label="resize the pane"
      aria-valuenow={Math.round(split * 100)}
      aria-valuemin={30}
      aria-valuemax={70}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") set(split + 0.03)
        else if (e.key === "ArrowRight") set(split - 0.03)
        else return
        e.preventDefault()
      }}
      onDoubleClick={() => setPref("split", null)}
      onPointerDown={(e) => {
        const desk = e.currentTarget.parentElement
        if (!desk) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        desk.dataset.dragging = ""
        const box = desk.getBoundingClientRect()
        const move = (ev: PointerEvent) => set((box.right - ev.clientX) / box.width)
        const up = () => {
          delete desk.dataset.dragging
          window.removeEventListener("pointermove", move)
          window.removeEventListener("pointerup", up)
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", up)
      }}
    />
  )
}
