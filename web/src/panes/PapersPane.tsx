import { useState } from "react"
import { Editor, langOf } from "../editor/Editor"
import { api, type SourceRef, type UnitDetail } from "../lib/api"
import { invalidate, keys, useQuery } from "../lib/query"
import { setPane } from "../lib/router"

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function PapersPane({ unit, item }: { unit: UnitDetail; item: string | null }) {
  const id = unit.summary.id
  const open = unit.sources.find((s) => s.relpath === item) ?? null
  if (open) return <Viewer unitId={id} source={open} />

  // The paper itself first, then whatever came with it.
  const sorted = [...unit.sources].sort((a, b) => Number(b.kind === "pdf") - Number(a.kind === "pdf"))
  const pulled = new Set(unit.sources.map((s) => s.relpath))
  const listed = unit.arxiv.filter((a) => ![...pulled].some((p) => p.includes(a)))

  return (
    <div className="pane-body pane-scroll">
      {unit.sources.length === 0 && listed.length === 0 && (
        <p className="pane-lede">
          nothing in sources/ yet. pull a paper by its arxiv id and it lands here as a pdf plus its tex.
        </p>
      )}
      {unit.sources.length > 0 && (
        <ul className="rows">
          {sorted.map((s) => (
            <li key={s.relpath}>
              <button type="button" onClick={() => setPane("papers", s.relpath)}>
                <span className="row-main">{s.relpath.replace(/^sources\//, "")}</span>
                <span className="row-meta num">{size(s.size)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pull unitId={id} listed={listed} />
    </div>
  )
}

function Pull({ unitId, listed }: { unitId: string; listed: string[] }) {
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pull = async (arxivId: string) => {
    const clean = arxivId.trim().replace(/^arxiv:/i, "")
    if (!clean || busy) return
    setBusy(clean)
    setError(null)
    try {
      await api.pullArxiv(unitId, clean)
      setValue("")
      invalidate(keys.unit(unitId))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="pull">
      {listed.map((a) => (
        <button key={a} type="button" className="link" disabled={!!busy} onClick={() => void pull(a)}>
          pull {a} (listed in unit.toml)
        </button>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void pull(value)
        }}
      >
        <label htmlFor="arxiv-id">arxiv id</label>
        <input
          id="arxiv-id"
          className="field num"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="1706.03762"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="btn" disabled={!value.trim() || !!busy}>
          pull
        </button>
      </form>
      {busy && <p className="pull-note">fetching {busy} from arxiv.org</p>}
      {error && <p className="pull-note is-bad">that didn't work. {error}</p>}
    </div>
  )
}

function Viewer({ unitId, source }: { unitId: string; source: SourceRef }) {
  const url = api.assetUrl(unitId, source.relpath)
  const isText = ["tex", "md", "txt", "typ"].includes(source.kind)
  return (
    <div className="pane-body">
      <div className="pane-sub">
        <button type="button" className="link" onClick={() => setPane("papers")}>
          all sources
        </button>
        <span className="pane-sub-title">{source.relpath.replace(/^sources\//, "")}</span>
      </div>
      {source.kind === "pdf" && (
        <iframe className="paper" title={source.name} src={`${url}#toolbar=0&navpanes=0&view=FitH`} />
      )}
      {isText && <TextSource unitId={unitId} source={source} />}
      {["png", "svg"].includes(source.kind) && (
        <div className="pane-scroll">
          <img className="paper-image" src={url} alt={source.name} />
        </div>
      )}
    </div>
  )
}

function TextSource({ unitId, source }: { unitId: string; source: SourceRef }) {
  const { data, error } = useQuery(`asset:${unitId}:${source.relpath}`, () =>
    api.assetText(unitId, source.relpath),
  )
  if (error) return <p className="pane-lede is-bad">couldn't read this file. {error.message}</p>
  if (data === undefined) return null
  return <Editor docKey={source.relpath} value={data} lang={langOf(source.name)} readOnly />
}
