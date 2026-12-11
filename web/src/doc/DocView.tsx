import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import type { HandoffMode, RenderHtml, WidgetRef } from "../lib/api"
import { reportFocus, toggleFold, useOpenFolds } from "../lib/session"
import { ask } from "../ui/actions"
import { WidgetFigure } from "../widgets/WidgetFigure"
import { morph, syncFolds } from "./morph"
import { ProblemWork } from "./ProblemWork"

export type Section = { id: string; text: string; level: number }

type Props = {
  unitId: string
  doc: RenderHtml
  widgets: WidgetRef[]
  attempts: Record<string, string>
  labData: Record<string, unknown>
  onSections: (sections: Section[]) => void
  onOpenWidget: (name: string) => void
}

type WidgetMount = { key: string; el: HTMLElement; name: string }
type ProblemMount = { key: string; el: HTMLElement; index: number; title: string }
type SymEntry = { key: string; symHtml: string; descHtml: string }
type EqLegendMount = { key: string; el: HTMLElement; entries: SymEntry[] }
const mountKeys = new WeakMap<HTMLElement, string>()
let mountSeq = 0

type SelBar = { x: number; y: number; text: string }

function EqLegend({ entries }: { entries: SymEntry[] }) {
  const [open, setOpen] = useState(false)
  if (entries.length === 0) return null
  return (
    <div className="rx-eq-legend-wrap" data-open={open || undefined}>
      <button
        type="button"
        className="rx-eq-sym-btn"
        onClick={() => setOpen((v) => !v)}
        title={open ? "hide equation symbols" : "inspect symbols in this equation"}
      >
        {open ? "hide symbols" : "symbols"}
      </button>
      {open && (
        <dl className="rx-where rx-where-pop">
          {entries.map((s) => (
            <div key={s.key} className="rx-where-row">
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: local Typst MathML symbol output */}
              <dt dangerouslySetInnerHTML={{ __html: s.symHtml }} />
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: local Typst HTML description output */}
              <dd dangerouslySetInnerHTML={{ __html: s.descHtml }} />
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** The compiled monograph, with its folds, inline widgets, problem scratchpads, equation symbol inspector, and selection ask-bar brought to life. */
export function DocView({ unitId, doc, widgets, attempts, labData, onSections, onOpenWidget }: Props) {
  const root = useRef<HTMLElement | null>(null)
  const [mounts, setMounts] = useState<WidgetMount[]>([])
  const [probMounts, setProbMounts] = useState<ProblemMount[]>([])
  const [eqMounts, setEqMounts] = useState<EqLegendMount[]>([])
  const [selBar, setSelBar] = useState<SelBar | null>(null)
  const open = useOpenFolds(unitId)
  const openKey = open.join(",")
  const lastHtml = useRef<string | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: open folds are synced by the next effect
  useLayoutEffect(() => {
    const el = root.current
    // A failed compile carries no html: keep showing the last good document.
    if (!el || !doc.ok || lastHtml.current === doc.html) return
    const first = lastHtml.current === null
    lastHtml.current = doc.html
    morph(el, doc.html)
    syncFolds(el, open)
    if (first) requestAnimationFrame(() => el.classList.add("rx-ready"))

    setMounts(
      Array.from(el.querySelectorAll<HTMLElement>("roxy-widget")).map((w) => {
        let key = mountKeys.get(w)
        if (!key) {
          key = `w${++mountSeq}`
          mountKeys.set(w, key)
        }
        return { key, el: w, name: w.dataset.name ?? "" }
      }),
    )

    // Parse unit-level `#symbols(...)` glossary and attach on-demand symbol legends to `.rx-eq` blocks.
    const glossary: SymEntry[] = Array.from(el.querySelectorAll<HTMLElement>("roxy-sym")).map((node) => ({
      key: (node.dataset.key ?? "").trim(),
      symHtml: node.querySelector("dt")?.innerHTML ?? node.dataset.key ?? "",
      descHtml: node.querySelector("dd")?.innerHTML ?? "",
    }))

    if (glossary.length > 0) {
      const eqs = Array.from(el.querySelectorAll<HTMLElement>(".rx-eq"))
      const eMounts: EqLegendMount[] = []
      for (const eq of eqs) {
        // Skip equations that already have an explicit `#where(...)` immediately following.
        if (eq.nextElementSibling?.classList.contains("rx-where")) continue
        const rawText = (eq.querySelector("math")?.textContent ?? "").replace(/\s+/g, "")
        const matched = glossary.filter((g) => {
          if (!g.key) return false
          // Match exact symbol tokens inside MathML identifiers/text.
          const k = g.key.replace(/\s+/g, "")
          return rawText.includes(k)
        })
        if (matched.length === 0) continue
        let slot = eq.querySelector<HTMLElement>(":scope > .rx-eq-sym-slot")
        if (!slot) {
          slot = document.createElement("div")
          slot.className = "rx-eq-sym-slot"
          eq.appendChild(slot)
        }
        let key = mountKeys.get(slot)
        if (!key) {
          key = `eq${++mountSeq}`
          mountKeys.set(slot, key)
        }
        eMounts.push({ key, el: slot, entries: matched })
      }
      setEqMounts(eMounts)
    } else {
      setEqMounts([])
    }

    // Attach an inline scratchpad mount inside every `#problem` environment.
    const problems = Array.from(el.querySelectorAll<HTMLElement>('section.rx-env[data-kind="problem"]'))
    const pMounts: ProblemMount[] = problems.map((sec, idx) => {
      let slot = sec.querySelector<HTMLElement>(":scope > .rx-prob-slot")
      if (!slot) {
        slot = document.createElement("div")
        slot.className = "rx-prob-slot"
        sec.appendChild(slot)
      }
      let key = mountKeys.get(slot)
      if (!key) {
        key = `p${++mountSeq}`
        mountKeys.set(slot, key)
      }
      const titleEl = sec.querySelector(".rx-title")
      const title = (titleEl?.textContent ?? `Problem ${idx + 1}`).trim()
      return { key, el: slot, index: idx + 1, title }
    })
    setProbMounts(pMounts)

    const sections = Array.from(el.querySelectorAll<HTMLElement>(":scope > h2, :scope > h3")).map((h, i) => {
      if (!h.id) h.id = `sec-${i + 1}`
      return { id: h.id, text: h.textContent ?? "", level: h.tagName === "H2" ? 2 : 3 }
    })
    onSections(sections)
  }, [doc.html, doc.ok])

  // biome-ignore lint/correctness/useExhaustiveDependencies: openKey stands in for the array
  useEffect(() => {
    if (root.current) syncFolds(root.current, open)
    reportFocus({ revealed_folds: open })
  }, [openKey])

  // Track highlighted text inside the monograph for instant one-click OpenCode ask/zoom/challenge.
  useEffect(() => {
    const updateSelection = () => {
      const sel = document.getSelection()
      if (
        !sel ||
        sel.isCollapsed ||
        !root.current ||
        !sel.anchorNode ||
        !root.current.contains(sel.anchorNode)
      ) {
        reportFocus({ selection: undefined })
        setSelBar(null)
        return
      }
      // Don't show the monograph selection bar while selecting inside a problem textarea.
      const anchorEl = sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode.parentElement
      if (anchorEl?.closest("textarea, input, .prob-work")) {
        setSelBar(null)
        return
      }
      const text = sel.toString().trim().slice(0, 4000)
      if (text.length < 3) {
        reportFocus({ selection: undefined })
        setSelBar(null)
        return
      }
      reportFocus({ selection: text })
      const range = sel.getRangeAt(0)
      const rect = range.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return
      setSelBar({
        x: Math.max(120, Math.min(window.innerWidth - 140, rect.left + rect.width / 2)),
        y: Math.max(52, rect.top - 10),
        text,
      })
    }
    document.addEventListener("selectionchange", updateSelection)
    return () => document.removeEventListener("selectionchange", updateSelection)
  }, [])

  const quickSend = async (mode: HandoffMode) => {
    if (!selBar) return
    const quoted = selBar.text
    setSelBar(null)
    window.getSelection()?.removeAllRanges()
    await ask(unitId, mode, "", { selection: quoted })
  }

  return (
    <>
      <style>{doc.css}</style>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: fold heads are real buttons; this only delegates their click */}
      <article
        ref={root}
        className="doc"
        onClick={(e) => {
          const head = (e.target as HTMLElement).closest(".rx-fold-head")
          const fold = head?.closest<HTMLElement>("roxy-fold")
          if (fold) toggleFold(unitId, Number(fold.dataset.idx))
        }}
      />

      {selBar && (
        <div
          role="toolbar"
          aria-label="ask opencode about selection"
          className="sel-bar"
          style={{ left: `${selBar.x}px`, top: `${selBar.y}px` }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button type="button" onClick={() => void quickSend("ask")}>
            ask
          </button>
          <button type="button" onClick={() => void quickSend("zoom")}>
            zoom
          </button>
          <button type="button" onClick={() => void quickSend("challenge")}>
            challenge
          </button>
        </div>
      )}

      {mounts.map((m) => {
        const widget = widgets.find((w) => w.name === m.name)
        return createPortal(
          widget ? (
            <WidgetFigure
              unitId={unitId}
              widget={widget}
              labData={labData}
              onOpenSource={() => onOpenWidget(widget.name)}
            />
          ) : (
            <p className="wg-error">there's no widgets/{m.name} in this unit.</p>
          ),
          m.el,
          m.key,
        )
      })}

      {probMounts.map((p) =>
        createPortal(
          <ProblemWork
            unitId={unitId}
            index={p.index}
            problemTitle={p.title}
            initialText={attempts[`p${p.index}.md`] ?? ""}
          />,
          p.el,
          p.key,
        ),
      )}

      {eqMounts.map((em) => createPortal(<EqLegend entries={em.entries} />, em.el, em.key))}
    </>
  )
}

/** Names of the widgets the document places itself. */
export function placedWidgets(html: string): Set<string> {
  const out = new Set<string>()
  for (const m of html.matchAll(/<roxy-widget[^>]*data-name="([^"]+)"/g)) out.add(m[1])
  return out
}
