import { useSyncExternalStore } from "react"

export type PalettePage = "root" | "status" | "ask" | "chat"
type State = { open: boolean; page: PalettePage }

let state: State = { open: false, page: "root" }
const subs = new Set<() => void>()

function set(next: State) {
  state = next
  for (const s of subs) s()
}

export const palette = {
  open: (page: PalettePage = "root") => set({ open: true, page }),
  close: () => set({ ...state, open: false }),
  page: (page: PalettePage) => set({ ...state, page }),
  toggle: () => set(state.open ? { ...state, open: false } : { open: true, page: "root" }),
}

export function usePalette(): State {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => state,
  )
}
