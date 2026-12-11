import { Editor } from "../editor/Editor"
import { useBuffer } from "../editor/useBuffer"
import { api, type LabRun, type UnitDetail } from "../lib/api"
import { invalidate, keys } from "../lib/query"
import { reportFocus, runLab, useLabState } from "../lib/session"
import { duration, useAgo } from "../lib/time"
import { checksLabel, Kbd, MOD, SaveLabel } from "../ui/bits"
import { CheckList } from "../ui/CheckList"

const TEMPLATE = `# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy"]
# ///
"""Checks for this unit. Each one prints a ROXY_CHECK:: line."""

import json


def check(name: str, passed: bool, detail: str = "") -> None:
    print("ROXY_CHECK::" + json.dumps({"name": name, "passed": bool(passed), "detail": detail}))


check("the lab runs", True, "replace me with a claim worth testing")
`

export function LabPane({ unit }: { unit: UnitDetail }) {
  const id = unit.summary.id
  if (unit.lab_py == null) {
    return (
      <div className="pane-empty">
        <p>this unit has no lab.py yet.</p>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await api.saveFile(id, "lab.py", TEMPLATE)
            invalidate(keys.unit(id))
          }}
        >
          start one
        </button>
      </div>
    )
  }
  return <Lab key={id} unit={unit} source={unit.lab_py} />
}

function Lab({ unit, source }: { unit: UnitDetail; source: string }) {
  const id = unit.summary.id
  const buf = useBuffer(id, "lab.py", source)
  const lab = useLabState(id)
  const run = unit.last_run ?? null

  const go = async () => {
    await buf.save()
    void runLab(id)
  }

  return (
    <div className="pane-body">
      <div className="pane-sub">
        <RunLine run={run} running={lab.running} />
        <SaveLabel state={buf.state} error={buf.error} />
        <button type="button" className="btn" onClick={() => void go()} disabled={lab.running}>
          run <Kbd>{MOD}↵</Kbd>
        </button>
      </div>
      <CheckList run={run} error={lab.error} />
      <Editor
        docKey={`${id}:lab.py`}
        value={buf.text}
        lang="python"
        autoFocus
        onChange={buf.change}
        onSave={() => void buf.save()}
        onRun={() => void go()}
        onCursor={(l) => reportFocus({ active_file: "lab.py", cursor_line: l })}
      />
      {run && <Output unitId={id} run={run} />}
    </div>
  )
}

function RunLine({ run, running }: { run: LabRun | null; running: boolean }) {
  const when = useAgo(run?.ran_at)
  if (running) return <span className="run-line">running lab.py</span>
  if (!run) return <span className="run-line">not run yet</span>
  const passed = run.checks.filter((c) => c.passed).length
  const bad = !run.ok
  return (
    <span className="run-line">
      <b className={bad ? "is-bad" : undefined}>
        {run.checks.length === 0 && bad ? `exited ${run.exit_code}` : checksLabel(passed, run.checks.length)}
      </b>
      <span>
        {when} · {duration(run.duration_ms)}
      </span>
    </span>
  )
}

function Output({ unitId, run }: { unitId: string; run: LabRun }) {
  const images = run.artifacts.filter((a) => /\.(png|svg|jpe?g|webp)$/i.test(a))
  const failed = run.exit_code !== 0
  if (!run.stdout.trim() && !run.stderr.trim() && images.length === 0) return null
  return (
    <details className="output" open={failed || undefined}>
      <summary>output{failed ? ` · exited ${run.exit_code}` : ""}</summary>
      {run.stderr.trim() && <pre className={failed ? "is-bad" : undefined}>{run.stderr.trim()}</pre>}
      {run.stdout.trim() && <pre>{run.stdout.trim()}</pre>}
      {images.map((a) => (
        <img key={a} src={`${api.assetUrl(unitId, a)}?t=${encodeURIComponent(run.ran_at)}`} alt={a} />
      ))}
    </details>
  )
}
