import { toast } from "sonner"
import { api, type HandoffMode, type Mastery } from "../lib/api"
import { getTheme, setTheme } from "../lib/prefs"
import { invalidate, keys } from "../lib/query"
import { getSelectionText } from "../lib/session"

export const MODES: { mode: HandoffMode; label: string; what: string }[] = [
  { mode: "advisor", label: "advisor", what: "one nudge, no spoilers" },
  { mode: "challenge", label: "challenge", what: "try to break what i think with a counterexample" },
  { mode: "zoom", label: "zoom", what: "explain exactly the hinge i'm stuck on" },
  { mode: "widget", label: "widget", what: "build an interactive figure for this" },
]

/** Build a handoff prompt for OpenCode and put it on the clipboard. */
export async function ask(unitId: string, mode: HandoffMode, note: string) {
  const selection = getSelectionText()
  try {
    const res = await api.handoff({
      mode,
      unit_id: unitId,
      selection: selection || undefined,
      note: note.trim() || undefined,
    })
    await navigator.clipboard.writeText(res.prompt)
    const quoted = selection ? " with the selection quoted" : ""
    toast(`${mode} prompt copied${quoted}. paste it into opencode.`)
  } catch (err) {
    toast.error(`couldn't build the prompt. ${err instanceof Error ? err.message : String(err)}`)
  }
}

export async function setStatus(unitId: string, status: Mastery) {
  try {
    await api.setStatus(unitId, status)
    invalidate(keys.unit(unitId))
    invalidate(keys.frontier)
  } catch (err) {
    toast.error(`status didn't change. ${err instanceof Error ? err.message : String(err)}`)
  }
}

export function flipTheme() {
  setTheme(getTheme() === "page" ? "board" : "page")
}
