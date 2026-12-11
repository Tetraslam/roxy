import { api, type WidgetRef } from "../lib/api"
import { keys, useQuery } from "../lib/query"
import { Freeform } from "./Freeform"
import { Structured } from "./Structured"

type Props = {
  unitId: string
  widget: WidgetRef
  labData: Record<string, unknown>
  /** unsaved source from the workbench, shown instead of the file on disk */
  draft?: string
  onOpenSource?: () => void
}

/** One widget as a figure: the instrument, then its caption. */
export function WidgetFigure({ unitId, widget, labData, draft, onOpenSource }: Props) {
  const { data, error } = useQuery(keys.widget(unitId, widget.name), () =>
    api.widgetText(unitId, widget.name),
  )
  const raw = draft ?? data
  if (error && raw === undefined)
    return (
      <p className="wg-error">
        couldn't load widgets/{widget.name}. {error.message}
      </p>
    )
  if (raw === undefined) return <div className="wg-pending" />

  if (widget.kind === "structured") {
    return (
      <div className="wg-wrap">
        <Structured raw={raw} />
        {onOpenSource && <SourceLink name={widget.name} onClick={onOpenSource} />}
      </div>
    )
  }
  return (
    <figure className="wg wg-wrap">
      <Freeform id={`${unitId}/${widget.name}`} title={widget.title} rawHtml={raw} labData={labData} />
      <figcaption>{widget.title}.</figcaption>
      {onOpenSource && <SourceLink name={widget.name} onClick={onOpenSource} />}
    </figure>
  )
}

function SourceLink({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className="link wg-source" onClick={onClick}>
      widgets/{name}
    </button>
  )
}
