import type { ReactNode } from "react"
import type { SaveState } from "../editor/useBuffer"
import type { Mastery } from "../lib/api"

/** Mastery as a disc that fills: empty, a quarter, a half, whole. No colour. */
export function MasteryMark({ status }: { status: Mastery }) {
  const r = 5
  const arc = {
    unseen: null,
    reading: `M6 6 L6 ${6 - r} A${r} ${r} 0 0 1 ${6 + r} 6 Z`,
    exercised: `M6 ${6 - r} A${r} ${r} 0 0 1 6 ${6 + r} Z`,
    proven: `M6 ${6 - r} A${r} ${r} 0 1 1 5.999 ${6 - r} Z`,
  }[status]
  return (
    <svg className="mastery" viewBox="0 0 12 12" width="13" height="13" role="img" aria-label={status}>
      <circle cx="6" cy="6" r={r} fill="none" stroke="currentColor" strokeWidth="1.1" />
      {arc && <path d={arc} fill="currentColor" />}
    </svg>
  )
}

/** The modifier as this machine's keyboard prints it. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "ctrl "

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

export function SaveLabel({ state, error }: { state: SaveState; error: string | null }) {
  if (state === "error") return <span className="save-state is-bad">not saved. {error}</span>
  return (
    <span className="save-state">
      {state === "saved" ? "saved" : state === "saving" ? "saving" : "unsaved"}
    </span>
  )
}

export function checksLabel(passed: number, total: number): string {
  if (total === 0) return "no checks"
  if (passed === total) return `${total} of ${total} pass`
  return `${total - passed} of ${total} failing`
}
