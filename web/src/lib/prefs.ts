import { useSyncExternalStore } from "react"

// Small persisted values. Each one is a string in localStorage under `roxy.*`.
const subs = new Set<() => void>()

function read(key: string): string | null {
  try {
    return localStorage.getItem(`roxy.${key}`)
  } catch {
    return null
  }
}

export function getPref(key: string): string | null {
  return read(key)
}

export function setPref(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(`roxy.${key}`)
    else localStorage.setItem(`roxy.${key}`, value)
  } catch {
    // private mode: the value just does not persist
  }
  for (const s of subs) s()
}

export function usePref(key: string): string | null {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => read(key),
  )
}

export type Theme = "page" | "board"

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === "board" ? "board" : "page"
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  setPref("theme", theme)
}

export function useTheme(): Theme {
  usePref("theme")
  return getTheme()
}

/** Resolved values of the theme tokens, for canvases and sandboxed frames. */
export function readTokens(): Record<string, string> {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    paper: v("--paper"),
    sunk: v("--sunk"),
    rule: v("--rule"),
    ruleStrong: v("--rule-strong"),
    ink: v("--ink"),
    ink2: v("--ink-2"),
    ink3: v("--ink-3"),
    accent: v("--accent-line"),
    mark: v("--hl-soft"),
    blue: v("--blue"),
    red: v("--red"),
    green: v("--green"),
  }
}
