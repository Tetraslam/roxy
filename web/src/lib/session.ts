// State that several parts of a unit screen share: the lab run in flight, which
// folds are open, and what is selected in the text.
import { useSyncExternalStore } from "react"
import { api, type Focus } from "./api"
import { getPref, setPref, usePref } from "./prefs"
import { invalidate, keys } from "./query"

const subs = new Set<() => void>()
const running = new Set<string>()
const labErrors = new Map<string, string>()
let snapshot = 0

function emit() {
  snapshot++
  for (const s of subs) s()
}

function useSession<T>(select: () => T): T {
  useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => snapshot,
  )
  return select()
}

export async function runLab(unitId: string) {
  if (running.has(unitId)) return
  running.add(unitId)
  labErrors.delete(unitId)
  emit()
  try {
    await api.runLab(unitId)
  } catch (err) {
    labErrors.set(unitId, err instanceof Error ? err.message : String(err))
  } finally {
    running.delete(unitId)
    invalidate(keys.unit(unitId))
    invalidate(keys.frontier)
    emit()
  }
}

export function useLabState(unitId: string) {
  return useSession(() => ({ running: running.has(unitId), error: labErrors.get(unitId) ?? null }))
}

// ---- folds ----

function parseFolds(raw: string | null): number[] {
  return (raw ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
}

export function getOpenFolds(unitId: string): number[] {
  return parseFolds(getPref(`folds.${unitId}`))
}

export function toggleFold(unitId: string, idx: number) {
  const open = new Set(getOpenFolds(unitId))
  if (open.has(idx)) open.delete(idx)
  else open.add(idx)
  setPref(`folds.${unitId}`, open.size ? [...open].sort((a, b) => a - b).join(",") : null)
}

export function useOpenFolds(unitId: string): number[] {
  return parseFolds(usePref(`folds.${unitId}`))
}

// ---- focus, reported to roxyd so OpenCode can ask where I am ----

const focus: Focus = { revealed_folds: [] }
let focusTimer = 0

export function reportFocus(patch: Partial<Focus>) {
  Object.assign(focus, patch)
  window.clearTimeout(focusTimer)
  focusTimer = window.setTimeout(() => api.postFocus({ ...focus }), 350)
}

/** The last non-empty selection made in the text, kept while focus is elsewhere. */
export function getSelectionText(): string {
  return focus.selection ?? ""
}
