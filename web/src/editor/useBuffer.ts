import { useCallback, useEffect, useRef, useState } from "react"
import { api } from "../lib/api"
import { invalidate, keys } from "../lib/query"

export type SaveState = "saved" | "dirty" | "saving" | "error"

/**
 * An editable copy of one unit file. Edits save themselves a beat after typing
 * stops; ⌘S saves now. If the file changes on disk while the buffer is clean
 * (OpenCode wrote it), the buffer takes the new text. Mount it under a key of
 * `unitId:path` so a different file gets a fresh buffer.
 */
export function useBuffer(unitId: string, path: string, serverText: string | undefined) {
  const [text, setText] = useState(serverText ?? "")
  const [state, setState] = useState<SaveState>("saved")
  const [error, setError] = useState<string | null>(null)
  const live = useRef({ text: serverText ?? "", saved: serverText ?? "", timer: 0, unitId, path })

  useEffect(() => {
    if (serverText === undefined) return
    const l = live.current
    if (l.text === l.saved && serverText !== l.text) {
      l.text = serverText
      l.saved = serverText
      setText(serverText)
    }
  }, [serverText])

  const save = useCallback(async () => {
    const l = live.current
    window.clearTimeout(l.timer)
    if (l.text === l.saved) return
    const sending = l.text
    setState("saving")
    try {
      await api.saveFile(l.unitId, l.path, sending)
      l.saved = sending
      setError(null)
      setState(l.text === sending ? "saved" : "dirty")
      invalidate(keys.doc(l.unitId))
      invalidate(keys.unit(l.unitId))
      invalidate(`widget:${l.unitId}:`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setState("error")
    }
  }, [])

  const change = useCallback(
    (next: string) => {
      const l = live.current
      l.text = next
      setText(next)
      setState("dirty")
      window.clearTimeout(l.timer)
      l.timer = window.setTimeout(() => void save(), 600)
    },
    [save],
  )

  // Leaving the pane must not lose the last half second of typing.
  useEffect(() => () => void save(), [save])

  return { text, state, error, change, save }
}
