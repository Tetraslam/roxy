import { useEffect, useRef } from "react"

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return !!target.closest("input, textarea, select, [contenteditable='true'], .cm-editor, [cmdk-root]")
}

export type KeyMap = Record<string, (e: KeyboardEvent) => void>

function chord(e: KeyboardEvent): string {
  let k = e.key.length === 1 ? e.key : e.key
  if (e.ctrlKey || e.metaKey) k = `mod+${k.toLowerCase()}`
  return k
}

/**
 * Window-level keys. Plain keys ("e", "?") and two-key sequences ("g f") only
 * fire when nothing is being typed into; "mod+k" style chords fire anywhere.
 */
export function useKeys(map: KeyMap, enabled = true) {
  const ref = useRef(map)
  ref.current = map
  useEffect(() => {
    if (!enabled) return
    let prefix = ""
    let timer = 0
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const k = chord(e)
      const mod = k.startsWith("mod+")
      if (!mod && (e.altKey || isTyping(e.target))) return
      const m = ref.current
      const seq = prefix ? `${prefix} ${k}` : k
      window.clearTimeout(timer)
      if (prefix && m[seq]) {
        prefix = ""
        e.preventDefault()
        m[seq](e)
        return
      }
      prefix = ""
      if (!mod && Object.keys(m).some((key) => key.startsWith(`${k} `))) {
        prefix = k
        timer = window.setTimeout(() => {
          prefix = ""
        }, 900)
        e.preventDefault()
        return
      }
      if (m[k]) {
        e.preventDefault()
        m[k](e)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.clearTimeout(timer)
    }
  }, [enabled])
}
