import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { html } from "@codemirror/lang-html"
import { json } from "@codemirror/lang-json"
import { python } from "@codemirror/lang-python"
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from "@codemirror/language"
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search"
import { Compartment, EditorState, type Extension } from "@codemirror/state"
import { drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view"
import { tags as t } from "@lezer/highlight"
import { vim } from "@replit/codemirror-vim"
import { useEffect, useRef } from "react"
import { usePref } from "../lib/prefs"
import { typst } from "./typst"

export type Lang = "typst" | "python" | "json" | "html" | "toml" | "text"

export function langOf(path: string): Lang {
  if (path.endsWith(".typ")) return "typst"
  if (path.endsWith(".py")) return "python"
  if (path.endsWith(".json")) return "json"
  if (path.endsWith(".html")) return "html"
  if (path.endsWith(".toml")) return "toml"
  return "text"
}

function language(lang: Lang): Extension {
  if (lang === "typst") return typst()
  if (lang === "python") return python()
  if (lang === "json") return json()
  if (lang === "html") return html()
  return []
}

// Every colour is a token, so the editor follows the theme without a rebuild.
const look = EditorView.theme({
  "&": { height: "100%", color: "var(--ink)", backgroundColor: "transparent", fontSize: "13px" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.62", overflow: "auto" },
  ".cm-content": { padding: "14px 0 40vh", caretColor: "var(--ink)" },
  ".cm-line": { padding: "0 20px 0 6px" },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--ink-3)",
    border: "none",
    paddingLeft: "8px",
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 6px", minWidth: "28px", fontSize: "11.5px" },
  ".cm-activeLine": { backgroundColor: "transparent" },
  "&.cm-focused .cm-activeLine": { backgroundColor: "var(--sunk-2)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--ink)", borderLeftWidth: "1.5px" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "var(--hl-select)",
  },
  ".cm-selectionMatch": { backgroundColor: "var(--hl-soft)" },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--rule-strong)",
  },
  ".cm-fat-cursor": { background: "var(--ink) !important", color: "var(--paper) !important" },
  "&:not(.cm-focused) .cm-fat-cursor": {
    background: "none !important",
    outline: "1px solid var(--ink-3) !important",
  },
  ".cm-panels": { backgroundColor: "var(--sunk)", color: "var(--ink)", borderTop: "1px solid var(--rule)" },
  ".cm-panels input, .cm-panels button": { font: "inherit" },
  ".cm-vim-panel": { padding: "3px 12px", fontFamily: "var(--font-mono)", fontSize: "12px" },
  ".cm-searchMatch": { backgroundColor: "var(--hl-soft)" },
})

const highlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--ink-3)", fontStyle: "italic" },
  { tag: t.heading, color: "var(--ink)", fontWeight: "700" },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword], color: "var(--accent-line)" },
  { tag: [t.string, t.special(t.string)], color: "var(--ink-2)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--blue)" },
  { tag: t.processingInstruction, color: "var(--blue)", fontWeight: "700" },
  { tag: [t.propertyName, t.labelName, t.attributeName], color: "var(--ink-2)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.tagName], color: "var(--ink)" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.monospace, color: "var(--ink-2)" },
  { tag: [t.escape, t.operator, t.punctuation, t.bracket], color: "var(--ink-2)" },
  { tag: t.invalid, color: "var(--red)" },
])

type Props = {
  /** identity of the buffer; the editor rebuilds when it changes */
  docKey: string
  value: string
  lang: Lang
  readOnly?: boolean
  autoFocus?: boolean
  line?: number | null
  onChange?: (value: string) => void
  onCursor?: (line: number) => void
  /** ⌘S */
  onSave?: () => void
  /** ⌘↵ */
  onRun?: () => void
}

export function Editor({
  docKey,
  value,
  lang,
  readOnly,
  autoFocus,
  line,
  onChange,
  onCursor,
  onSave,
  onRun,
}: Props) {
  const host = useRef<HTMLDivElement | null>(null)
  const view = useRef<EditorView | null>(null)
  const vimSlot = useRef(new Compartment())
  const syncing = useRef(false)
  const vimOn = usePref("vim") === "on"
  const handlers = useRef({ onChange, onCursor, onSave, onRun })
  handlers.current = { onChange, onCursor, onSave, onRun }

  // biome-ignore lint/correctness/useExhaustiveDependencies: built once per buffer; value and vim sync below
  useEffect(() => {
    if (!host.current) return
    const state = EditorState.create({
      doc: value,
      extensions: [
        vimSlot.current.of(vimOn ? vim() : []),
        lineNumbers(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        EditorView.lineWrapping,
        EditorState.readOnly.of(!!readOnly),
        keymap.of([
          {
            key: "Mod-s",
            preventDefault: true,
            run: () => {
              handlers.current.onSave?.()
              return true
            },
          },
          {
            key: "Mod-Enter",
            preventDefault: true,
            run: () => {
              handlers.current.onRun?.()
              return !!handlers.current.onRun
            },
          },
          {
            key: "Escape",
            run: (v) => {
              // When Vim is off, Esc leaves the editor so studio shortcuts (l, p, e, esc) work cleanly.
              if (localStorage.getItem("roxy.vim") !== "on") {
                v.contentDOM.blur()
                return true
              }
              return false
            },
          },
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        language(lang),
        syntaxHighlighting(highlight),
        look,
        EditorView.updateListener.of((u) => {
          if (u.docChanged && !syncing.current) handlers.current.onChange?.(u.state.doc.toString())
          if (u.selectionSet || u.focusChanged) {
            handlers.current.onCursor?.(u.state.doc.lineAt(u.state.selection.main.head).number)
          }
        }),
      ],
    })
    const v = new EditorView({ state, parent: host.current })
    view.current = v
    if (autoFocus) v.focus()
    return () => {
      v.destroy()
      view.current = null
    }
  }, [docKey, lang, readOnly])

  // The file changed underneath (OpenCode wrote it): take the new text, keep the cursor.
  useEffect(() => {
    const v = view.current
    if (!v) return
    const current = v.state.doc.toString()
    if (current === value) return
    const head = Math.min(v.state.selection.main.head, value.length)
    syncing.current = true
    v.dispatch({ changes: { from: 0, to: current.length, insert: value }, selection: { anchor: head } })
    syncing.current = false
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: vimSlot.current.reconfigure(vimOn ? vim() : []) })
  }, [vimOn])

  // biome-ignore lint/correctness/useExhaustiveDependencies: jump when asked, including to the same line of another buffer
  useEffect(() => {
    const v = view.current
    if (!v || !line) return
    const target = v.state.doc.line(Math.min(Math.max(1, line), v.state.doc.lines))
    v.dispatch({
      selection: { anchor: target.from },
      effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    })
    v.focus()
  }, [line, docKey])

  return <div ref={host} className="editor" />
}
