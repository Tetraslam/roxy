import { Editor, langOf } from "../editor/Editor"
import { useBuffer } from "../editor/useBuffer"
import { api, type RenderHtml, type UnitDetail } from "../lib/api"
import { parseDiagnostics } from "../lib/diagnostics"
import { keys, useQuery } from "../lib/query"
import { setPane } from "../lib/router"
import { reportFocus } from "../lib/session"
import { SaveLabel } from "../ui/bits"

type Props = { unit: UnitDetail; doc: RenderHtml | undefined; item: string | null; line: number | null }

export function SourcePane({ unit, doc, item, line }: Props) {
  const widgetFiles = unit.widgets.map((w) => `widgets/${w.name}`)
  const allFiles = ["notes.typ", "unit.toml", ...widgetFiles]
  const path = item && allFiles.includes(item) ? item : "notes.typ"
  return (
    <SourceFile
      key={`${unit.summary.id}:${path}`}
      unit={unit}
      doc={doc}
      path={path}
      files={allFiles}
      line={line}
    />
  )
}

function SourceFile({
  unit,
  doc,
  path,
  files,
  line,
}: {
  unit: UnitDetail
  doc: RenderHtml | undefined
  path: string
  files: string[]
  line: number | null
}) {
  const id = unit.summary.id
  const isWidget = path.startsWith("widgets/")
  const widgetName = isWidget ? path.slice("widgets/".length) : ""
  const widgetQ = useQuery(isWidget ? keys.widget(id, widgetName) : null, () =>
    api.widgetText(id, widgetName),
  )

  const server =
    path === "notes.typ" ? unit.notes_typ : path === "unit.toml" ? unit.unit_toml_raw : (widgetQ.data ?? "")

  const buf = useBuffer(id, path, server)
  const errors = path === "notes.typ" && doc && !doc.ok ? parseDiagnostics(doc.error ?? "") : []

  return (
    <div className="pane-body">
      <div className="pane-sub">
        <div className="seg" role="tablist" aria-label="file">
          {files.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={f === path}
              onClick={() => setPane("source", f)}
            >
              {f.replace(/^widgets\//, "")}
            </button>
          ))}
        </div>
        <SaveLabel state={buf.state} error={buf.error} />
      </div>
      {isWidget && widgetQ.data === undefined ? (
        <p className="pane-empty">loading {path}…</p>
      ) : (
        <Editor
          docKey={`${id}:${path}`}
          value={buf.text}
          lang={langOf(path)}
          line={line}
          onChange={buf.change}
          onSave={() => void buf.save()}
          onCursor={(l) => reportFocus({ active_file: path, cursor_line: l })}
        />
      )}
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
