import { Editor, langOf } from "../editor/Editor"
import { useBuffer } from "../editor/useBuffer"
import type { RenderHtml, UnitDetail } from "../lib/api"
import { parseDiagnostics } from "../lib/diagnostics"
import { setPane } from "../lib/router"
import { reportFocus } from "../lib/session"
import { SaveLabel } from "../ui/bits"

const FILES = ["notes.typ", "unit.toml"] as const

type Props = { unit: UnitDetail; doc: RenderHtml | undefined; item: string | null; line: number | null }

export function SourcePane({ unit, doc, item, line }: Props) {
  const path = FILES.includes(item as (typeof FILES)[number]) ? (item as string) : "notes.typ"
  return <SourceFile key={`${unit.summary.id}:${path}`} unit={unit} doc={doc} path={path} line={line} />
}

function SourceFile({
  unit,
  doc,
  path,
  line,
}: {
  unit: UnitDetail
  doc: RenderHtml | undefined
  path: string
  line: number | null
}) {
  const id = unit.summary.id
  const server = path === "notes.typ" ? unit.notes_typ : unit.unit_toml_raw
  const buf = useBuffer(id, path, server)
  const errors = path === "notes.typ" && doc && !doc.ok ? parseDiagnostics(doc.error ?? "") : []

  return (
    <div className="pane-body">
      <div className="pane-sub">
        <div className="seg" role="tablist" aria-label="file">
          {FILES.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={f === path}
              onClick={() => setPane("source", f)}
            >
              {f}
            </button>
          ))}
        </div>
        <SaveLabel state={buf.state} error={buf.error} />
      </div>
      <Editor
        docKey={`${id}:${path}`}
        value={buf.text}
        lang={langOf(path)}
        autoFocus
        line={line}
        onChange={buf.change}
        onSave={() => void buf.save()}
        onCursor={(l) => reportFocus({ active_file: path, cursor_line: l })}
      />
      {errors.length > 0 && (
        <ul className="diagnostics">
          {errors.map((e) => (
            <li key={`${e.line}:${e.message}`}>
              <button type="button" onClick={() => setPane("source", "notes.typ", e.line)}>
                <span className="num">{e.where}</span>
                {e.message}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
