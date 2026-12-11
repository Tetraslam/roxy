export type Diagnostic = { where: string; line: number | null; message: string }

/** `units/t/s/notes.typ:12:4: error: unknown variable: foo` */
export function parseDiagnostics(raw: string): Diagnostic[] {
  return raw
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      const m = l.match(/^(?:.*\/)?([^/:]+):(\d+):(\d+):\s*error:\s*(.*)$/)
      if (!m) return { where: "", line: null, message: l.replace(/^error:\s*/, "") }
      return { where: `${m[1]}:${m[2]}`, line: m[1] === "notes.typ" ? Number(m[2]) : null, message: m[4] }
    })
}
