import { Editor, langOf } from "../editor/Editor"
import { useBuffer } from "../editor/useBuffer"
import { api, type UnitDetail, type WidgetRef } from "../lib/api"
import { keys, useQuery } from "../lib/query"
import { setPane } from "../lib/router"
import { SaveLabel } from "../ui/bits"
import { WidgetFigure } from "../widgets/WidgetFigure"

export function WidgetsPane({ unit, item }: { unit: UnitDetail; item: string | null }) {
  const id = unit.summary.id
  if (unit.widgets.length === 0) {
    return (
      <div className="pane-body pane-scroll">
        <p className="pane-lede">
          no widgets in this unit. a json spec in widgets/ gives a plot with sliders, an html file gives
          anything. asking opencode for one (a, then widget) is the quick way.
        </p>
      </div>
    )
  }
  const widget = unit.widgets.find((w) => w.name === item) ?? unit.widgets[0]
  return (
    <div className="pane-body">
      <div className="pane-sub">
        <div className="seg" role="tablist" aria-label="widget">
          {unit.widgets.map((w) => (
            <button
              key={w.name}
              type="button"
              role="tab"
              aria-selected={w.name === widget.name}
              onClick={() => setPane("widgets", w.name)}
            >
              {w.name}
            </button>
          ))}
        </div>
      </div>
      <Bench key={`${id}:${widget.name}`} unit={unit} widget={widget} />
    </div>
  )
}

function Bench({ unit, widget }: { unit: UnitDetail; widget: WidgetRef }) {
  const id = unit.summary.id
  const { data } = useQuery(keys.widget(id, widget.name), () => api.widgetText(id, widget.name))
  const buf = useBuffer(id, widget.relpath, data)
  if (data === undefined) return null
  return (
    <>
      <div className="bench-stage">
        {/* structured specs redraw on every keystroke; html frames reload when the file saves */}
        <WidgetFigure
          unitId={id}
          widget={widget}
          labData={unit.last_run?.data ?? {}}
          draft={widget.kind === "structured" ? buf.text : undefined}
        />
      </div>
      <div className="pane-sub pane-sub-mid">
        <span className="pane-sub-title">{widget.relpath}</span>
        <SaveLabel state={buf.state} error={buf.error} />
      </div>
      <Editor
        docKey={`${id}:${widget.relpath}`}
        value={buf.text}
        lang={langOf(widget.name)}
        onChange={buf.change}
        onSave={() => void buf.save()}
      />
    </>
  )
}
