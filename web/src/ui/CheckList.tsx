import type { LabRun } from "../lib/api"

export function CheckList({ run, error }: { run: LabRun | null; error?: string | null }) {
  if (error) return <p className="checks-note is-bad">the run didn't start. {error}</p>
  if (!run || run.checks.length === 0) return null
  return (
    <ul className="checks">
      {run.checks.map((c) => (
        <li key={c.name} data-pass={c.passed}>
          <span className="check-mark" role="img" aria-label={c.passed ? "pass" : "fail"}>
            {c.passed ? "✓" : "✗"}
          </span>
          <span className="check-name">{c.name}</span>
          {c.detail && <span className="check-detail">{c.detail}</span>}
        </li>
      ))}
    </ul>
  )
}
