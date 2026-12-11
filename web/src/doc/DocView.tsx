import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import type { RenderHtml, WidgetRef } from "../lib/api"
import { reportFocus, toggleFold, useOpenFolds } from "../lib/session"
import { WidgetFigure } from "../widgets/WidgetFigure"
import { morph, syncFolds } from "./morph"

export type Section = { id: string; text: string; level: number }

type Props = {
  unitId: string
  doc: RenderHtml
  widgets: WidgetRef[]
  labData: Record<string, unknown>
  onSections: (sections: Section[]) => void
  onOpenWidget: (name: string) => void
}

type Mount = { key: string; el: HTMLElement; name: string }
const mountKeys = new WeakMap<HTMLElement, string>()
let mountSeq = 0

/** The compiled monograph, with its folds and inline widgets brought to life. */
export function DocView({ unitId, doc, widgets, labData, onSections, onOpenWidget }: Props) {
  const root = useRef<HTMLElement | null>(null)
  const [mounts, setMounts] = useState<Mount[]>([])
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

  // Remember what is selected in the text, so a handoff can quote it.
  useEffect(() => {
    const onSelect = () => {
      const sel = document.getSelection()
      if (!sel || !root.current || !sel.anchorNode || !root.current.contains(sel.anchorNode)) return
      reportFocus({ selection: sel.isCollapsed ? undefined : sel.toString().trim().slice(0, 4000) })
    }
    document.addEventListener("selectionchange", onSelect)
    return () => document.removeEventListener("selectionchange", onSelect)
  }, [])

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
    </>
  )
}

/** Names of the widgets the document places itself. */
export function placedWidgets(html: string): Set<string> {
  const out = new Set<string>()
  for (const m of html.matchAll(/<roxy-widget[^>]*data-name="([^"]+)"/g)) out.add(m[1])
  return out
}
