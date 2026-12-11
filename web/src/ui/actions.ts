import { toast } from "sonner"
import { api, type HandoffMode, type Mastery } from "../lib/api"
import { getTheme, setTheme } from "../lib/prefs"
import { invalidate, keys } from "../lib/query"
import { getSelectionText } from "../lib/session"

export const MODES: { mode: HandoffMode; label: string; what: string }[] = [
  { mode: "advisor", label: "nudge", what: "one surgical hint, no spoilers" },
  { mode: "challenge", label: "challenge", what: "try to break my derivation with a counterexample" },
  { mode: "zoom", label: "zoom", what: "explain the exact hinge or missing prerequisite" },
  { mode: "widget", label: "widget", what: "build an interactive figure for this" },
]

/** Send a handoff straight into the attached live OpenCode session (fallback to clipboard if none attached). */
export async function ask(
  unitId: string,
  mode: HandoffMode,
  note: string,
  extra?: { selection?: string; problem_title?: string; attempt?: string },
) {
  const selection = extra?.selection ?? getSelectionText()
  try {
    const res = await api.handoff({
      mode,
      unit_id: unitId,
      selection: selection || undefined,
      problem_title: extra?.problem_title,
      attempt: extra?.attempt,
      note: note.trim() || undefined,
    })
    if (res.sent) {
      const target = res.session_title || res.session_id || "opencode"
      toast(`sent to ${target}`)
      invalidate("opencode.sessions")
      return true
    }
    await navigator.clipboard.writeText(res.prompt).catch(() => undefined)
    if (res.send_error) {
      toast.error(`couldn't send to opencode (${res.send_error}); copied to clipboard`)
    } else {
      toast("no opencode session attached — copied prompt (attach a chat in the top bar)")
    }
    return false
  } catch (err) {
    toast.error(`couldn't send. ${err instanceof Error ? err.message : String(err)}`)
    return false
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
