import { useEffect, useRef, useState } from "react"
import { api } from "../lib/api"
import { invalidate, keys } from "../lib/query"
import { ask } from "../ui/actions"

type Props = {
  unitId: string
  index: number
  problemTitle: string
  initialText: string
}

/**
 * Inline scratchpad + direct OpenCode spar controls mounted directly below each
 * `#problem` in the monograph. Persists to plain `attempts/p<N>.md` on disk.
 */
export function ProblemWork({ unitId, index, problemTitle, initialText }: Props) {
  const filename = `p${index}.md`
  const relpath = `attempts/${filename}`
  const [text, setText] = useState(initialText)
  const [open, setOpen] = useState(initialText.trim().length > 0)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle")
  const [sending, setSending] = useState(false)
  const timerRef = useRef<number | null>(null)
  const lastSavedRef = useRef(initialText)

  useEffect(() => {
    if (initialText !== lastSavedRef.current) {
      lastSavedRef.current = initialText
      setText(initialText)
      if (initialText.trim().length > 0) setOpen(true)
    }
  }, [initialText])

  const persist = async (val: string) => {
    if (val === lastSavedRef.current) return
    setSaveState("saving")
    try {
      await api.saveFile(unitId, relpath, val)
      lastSavedRef.current = val
      setSaveState("saved")
      invalidate(keys.unit(unitId))
    } catch {
      setSaveState("idle")
    }
  }

  const onChange = (val: string) => {
    setText(val)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void persist(val), 600)
  }

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const send = async (mode: "challenge" | "advisor") => {
    if (sending) return
    setSending(true)
    try {
      if (text !== lastSavedRef.current) await persist(text)
      await ask(unitId, mode, "", {
        problem_title: problemTitle || `Problem ${index}`,
        attempt: text.trim() || undefined,
      })
    } finally {
      setSending(false)
    }
  }

  const hasDraft = text.trim().length > 0

  return (
    <div className="prob-work">
      <div className="prob-actions">
        <button type="button" className="prob-btn" onClick={() => setOpen((v) => !v)}>
          {open ? "hide work" : hasDraft ? "your attempt" : "write attempt"}
        </button>
        <span className="prob-sep">·</span>
        <button
          type="button"
          className="prob-btn"
          disabled={sending}
          onClick={() => void send("challenge")}
          title="send this problem and your attempt to the attached OpenCode chat for a counterexample"
        >
          {hasDraft ? "challenge my attempt" : "challenge"}
        </button>
        <span className="prob-sep">·</span>
        <button
          type="button"
          className="prob-btn"
          disabled={sending}
          onClick={() => void send("advisor")}
          title="ask attached OpenCode chat for one surgical nudge (no spoilers)"
        >
          nudge
        </button>
        {saveState === "saving" && <span className="prob-meta">saving…</span>}
        {saveState === "saved" && <span className="prob-meta">saved to {relpath}</span>}
      </div>

      {open && (
        <div className="prob-pad">
          <textarea
            value={text}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => void persist(text)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault()
                void send("challenge")
              } else if (e.key === "Escape") {
                e.currentTarget.blur()
              }
            }}
            rows={Math.max(4, Math.min(14, text.split("\n").length + 1))}
            placeholder="sketch your proof, counterexample, or derivation here — saved to attempts/ and sent when you click challenge (⌘↵)"
            spellCheck={false}
          />
        </div>
      )}
    </div>
  )
}
