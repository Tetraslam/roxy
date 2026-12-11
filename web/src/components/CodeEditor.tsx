import { defaultKeymap, history, historyKeymap } from "@codemirror/commands"
import { python } from "@codemirror/lang-python"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { Compartment, EditorState } from "@codemirror/state"
import { EditorView, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { vim } from "@replit/codemirror-vim"
import { useEffect, useRef } from "react"

interface CodeEditorProps {
  value: string
  language: "typst" | "python"
  vimMode: boolean
  onChange: (next: string) => void
  onSave?: () => void
  onRun?: () => void
  onCursorLine?: (line: number) => void
}

const roxyHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--accent)", fontWeight: "600" },
  { tag: tags.comment, color: "var(--ink-muted)", fontStyle: "italic" },
  { tag: tags.string, color: "var(--ok)" },
  { tag: tags.number, color: "var(--blue)" },
  { tag: tags.definition(tags.variableName), color: "var(--blue)", fontWeight: "600" },
  { tag: tags.function(tags.variableName), color: "var(--blue)" },
  { tag: tags.operator, color: "var(--ink-secondary)" },
])

export function CodeEditor({
  value,
  language,
  vimMode,
  onChange,
  onSave,
  onRun,
  onCursorLine,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const vimCompRef = useRef(new Compartment())
  const callbacksRef = useRef({ onChange, onSave, onRun, onCursorLine })
  callbacksRef.current = { onChange, onSave, onRun, onCursorLine }

  // biome-ignore lint/correctness/useExhaustiveDependencies: recreate editor cleanly only on language change
  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const extensions = [
      vimCompRef.current.of(vimMode ? vim() : []),
      lineNumbers(),
      highlightActiveLine(),
      history(),
      syntaxHighlighting(roxyHighlight),
      EditorView.lineWrapping,
      keymap.of([
        {
          key: "Mod-s",
          run: () => {
            callbacksRef.current.onSave?.()
            return true
          },
        },
        {
          key: "Mod-Enter",
          run: () => {
            callbacksRef.current.onRun?.()
            return true
          },
        },
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) {
          callbacksRef.current.onChange(u.state.doc.toString())
        }
        if (u.selectionSet) {
          const line = u.state.doc.lineAt(u.state.selection.main.head).number
          callbacksRef.current.onCursorLine?.(line)
        }
      }),
    ]
    if (language === "python") {
      extensions.push(python())
    }

    const view = new EditorView({
      state: EditorState.create({ doc: value, extensions }),
      parent: host,
    })
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [language])

  // Sync Vim mode dynamically without losing document state
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: vimCompRef.current.reconfigure(vimMode ? vim() : []),
    })
  }, [vimMode])

  // Sync external file reloads (e.g. when switching units or OpenCode edits the file)
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const cur = view.state.doc.toString()
    if (cur !== value) {
      view.dispatch({
        changes: { from: 0, to: cur.length, insert: value },
      })
    }
  }, [value])

  return <div ref={hostRef} className="h-full w-full overflow-hidden" />
}
