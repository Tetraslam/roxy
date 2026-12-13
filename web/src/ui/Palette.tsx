import { Command } from "cmdk"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api, type Frontier, MASTERY, type UnitDetail } from "../lib/api"
import { getTheme, setPref, usePref } from "../lib/prefs"
import { invalidate, useQuery } from "../lib/query"
import { go, type Pane, setPane, useRoute } from "../lib/router"
import { runLab } from "../lib/session"
import { ask, flipTheme, MODES, setStatus } from "./actions"
import { Kbd, MasteryMark, MOD } from "./bits"
import { palette, usePalette } from "./paletteStore"

const PANE_ITEMS: { pane: Pane; label: string; key: string }[] = [
  { pane: "lab", label: "open lab & checks", key: "l" },
  { pane: "papers", label: "open paper / sources", key: "p" },
  { pane: "source", label: "edit typst, config & widgets", key: "e" },
]

type Props = { frontier: Frontier | undefined; unit: UnitDetail | undefined }

/** Every action in the studio, one keystroke away. Also where OpenCode session attachment lives. */
export function Palette({ frontier, unit }: Props) {
  const { open, page } = usePalette()
  const route = useRoute()
  const [query, setQuery] = useState("")
  const vim = usePref("vim") === "on"
  const unitId = route.unitId
  const oc = useQuery(open ? "opencode.sessions" : null, () => api.opencodeSessions())

  // biome-ignore lint/correctness/useExhaustiveDependencies: clear the field whenever the page changes or it reopens
  useEffect(() => setQuery(""), [open, page])

  const done = (fn: () => void) => () => {
    palette.close()
    fn()
  }

  const attach = async (sessionId: string, sessionTitle: string) => {
    try {
      await api.opencodeAttach({ session_id: sessionId, session_title: sessionTitle })
      invalidate("opencode.sessions")
      toast(`attached to ${sessionTitle}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    }
  }

  const toggleContextMode = async () => {
    const next = oc.data?.attached.context_mode === "lean" ? "auto" : "lean"
    try {
      await api.opencodeAttach({ context_mode: next })
      invalidate("opencode.sessions")
      toast(next === "auto" ? "turn context: auto-append focus on send" : "turn context: lean pointer only")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    }
  }

  const createNewSession = async () => {
    const title = unit ? `roxy · ${unit.summary.title}` : "roxy study session"
    try {
      const cfg = await api.opencodeNew(title)
      invalidate("opencode.sessions")
      toast(`started & attached: ${cfg.session_title ?? title}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    }
  }

  const attachedTitle = oc.data?.attached.session_title || oc.data?.attached.session_id || null

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(o) => (o ? palette.open() : palette.close())}
      label="command palette"
      shouldFilter={page !== "ask"}
      loop
      onKeyDown={(e) => {
        if (page !== "root" && e.key === "Backspace" && query === "") {
          e.preventDefault()
          palette.page("root")
        }
      }}
    >
      <div className="cmd-head">
        {page !== "root" && (
          <span className="cmd-crumb">
            {page === "ask"
              ? attachedTitle
                ? `send to ${attachedTitle.slice(0, 22)}`
                : "ask opencode"
              : page === "chat"
                ? "opencode chat"
                : "status"}
          </span>
        )}
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={
            page === "ask"
              ? "optional note — Enter sends straight to attached opencode chat"
              : page === "chat"
                ? "pick a live opencode session to attach"
                : page === "status"
                  ? "where is this unit, honestly"
                  : "go to a unit or do something"
          }
        />
      </div>
      <Command.List>
        <Command.Empty>nothing matches.</Command.Empty>

        {page === "chat" && (
          <>
            <Command.Group heading="opencode sessions">
              {oc.data && !oc.data.available && (
                <Command.Item value="offline" disabled>
                  <span>opencode service not reachable</span>
                </Command.Item>
              )}
              {oc.data?.sessions.map((s) => {
                const isAttached = oc.data?.attached.session_id === s.id
                return (
                  <Command.Item
                    key={s.id}
                    value={`${s.title} ${s.id}`}
                    onSelect={done(() => void attach(s.id, s.title))}
                  >
                    <span
                      className="bar-dot"
                      data-state={s.active ? "running" : isAttached ? "attached" : "idle"}
                    />
                    <span>{s.title}</span>
                    {s.active && <span className="cmd-what">running</span>}
                    {isAttached && <span className="cmd-key">attached</span>}
                  </Command.Item>
                )
              })}
            </Command.Group>
            <Command.Group heading="options">
              <Command.Item
                value="new fresh study session opencode"
                onSelect={done(() => void createNewSession())}
              >
                <span>start a new opencode study session</span>
              </Command.Item>
              <Command.Item
                value="context mode auto lean prompt cache"
                onSelect={done(() => void toggleContextMode())}
              >
                <span>
                  turn context:{" "}
                  {oc.data?.attached.context_mode === "lean"
                    ? "lean pointer (switch to auto-append)"
                    : "auto-append focus (switch to lean)"}
                </span>
              </Command.Item>
              {oc.data?.attached.session_id && (
                <Command.Item
                  value="detach disconnect clipboard only"
                  onSelect={done(() => void attach("", ""))}
                >
                  <span>detach (copy prompts to clipboard instead)</span>
                </Command.Item>
              )}
            </Command.Group>
          </>
        )}

        {page === "status" && unit && unitId && (
          <Command.Group>
            {MASTERY.map((s) => (
              <Command.Item key={s} value={s} onSelect={done(() => void setStatus(unitId, s))}>
                <MasteryMark status={s} />
                <span>{s}</span>
                <span className="cmd-what">{STATUS_WHAT[s]}</span>
                {unit.summary.status === s && <span className="cmd-key">now</span>}
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {page === "ask" && unitId && (
          <>
            <Command.Group
              heading={
                attachedTitle ? `direct send → ${attachedTitle}` : "not attached (copies to clipboard)"
              }
            >
              {MODES.map((m) => (
                <Command.Item
                  key={m.mode}
                  value={m.mode}
                  onSelect={done(() => void ask(unitId, m.mode, query))}
                >
                  <span>{m.label}</span>
                  <span className="cmd-what">{m.what}</span>
                </Command.Item>
              ))}
            </Command.Group>
            <Command.Group>
              <Command.Item
                value="switch change attach opencode session"
                onSelect={() => palette.page("chat")}
              >
                <span>switch attached opencode chat…</span>
                <Kbd>c</Kbd>
              </Command.Item>
            </Command.Group>
          </>
        )}

        {page === "root" && (
          <>
            {unitId && (
              <Command.Group heading="this unit">
                {PANE_ITEMS.map((p) => (
                  <Command.Item key={p.pane} value={p.label} onSelect={done(() => setPane(p.pane))}>
                    <span>{p.label}</span>
                    <Kbd>{p.key}</Kbd>
                  </Command.Item>
                ))}
                {route.pane && (
                  <Command.Item value="close pane back to reading" onSelect={done(() => setPane(null))}>
                    <span>close the pane</span>
                    <Kbd>esc</Kbd>
                  </Command.Item>
                )}
                {unit?.summary.has_lab && (
                  <Command.Item value="run checks lab" onSelect={done(() => void runLab(unitId))}>
                    <span>run the checks</span>
                    <Kbd>r</Kbd>
                  </Command.Item>
                )}
                <Command.Item
                  value="ask opencode advisor challenge zoom widget handoff"
                  onSelect={() => palette.page("ask")}
                >
                  <span>send to opencode</span>
                  <Kbd>a</Kbd>
                </Command.Item>
                <Command.Item
                  value="attach chat session opencode switch"
                  onSelect={() => palette.page("chat")}
                >
                  <span>{attachedTitle ? `attached chat: ${attachedTitle}` : "attach opencode chat"}</span>
                  <Kbd>c</Kbd>
                </Command.Item>
                <Command.Item value="set status mastery" onSelect={() => palette.page("status")}>
                  <span>set status</span>
                  <Kbd>s</Kbd>
                </Command.Item>
              </Command.Group>
            )}
            <Command.Group heading="go to">
              {unitId && (
                <Command.Item value="frontier contents all units" onSelect={done(() => go(null))}>
                  <span>frontier</span>
                  <Kbd>g f</Kbd>
                </Command.Item>
              )}
              {frontier?.units
                .filter((u) => u.id !== unitId)
                .map((u) => (
                  <Command.Item
                    key={u.id}
                    value={`${u.title} ${u.id}`}
                    keywords={u.tags}
                    onSelect={done(() => go(u.id))}
                  >
                    <MasteryMark status={u.status} />
                    <span>{u.title}</span>
                    <span className="cmd-what">
                      {frontier.tracks.find((t) => t.id === u.track)?.title ?? u.track}
                    </span>
                  </Command.Item>
                ))}
            </Command.Group>
            <Command.Group heading="studio">
              <Command.Item value="theme page board light dark" onSelect={done(flipTheme)}>
                <span>switch to the {getTheme() === "page" ? "board" : "page"}</span>
                <Kbd>t</Kbd>
              </Command.Item>
              <Command.Item value="vim keys editor" onSelect={done(() => setPref("vim", vim ? null : "on"))}>
                <span>{vim ? "turn vim keys off" : "turn vim keys on"}</span>
              </Command.Item>
            </Command.Group>
            <Command.Group heading="keys">
              {KEYS.map(([k, what]) => (
                <Command.Item key={k} value={`key ${k} ${what}`} disabled>
                  <span>{what}</span>
                  <Kbd>{k}</Kbd>
                </Command.Item>
              ))}
            </Command.Group>
          </>
        )}
      </Command.List>
    </Command.Dialog>
  )
}

const STATUS_WHAT: Record<string, string> = {
  unseen: "haven't opened it",
  reading: "working through it",
  exercised: "did the problems",
  proven: "checks pass and i can rederive it",
}

const KEYS: [string, string][] = [
  ["l / p / e", "toggle lab, paper, or source editor"],
  ["i", "focus the open editor (esc or ⌘\\ to leave)"],
  ["a / c", "send to opencode / switch attached chat"],
  ["j k", "scroll, or move through the frontier"],
  ["n N", "next and previous hint/derivation fold"],
  ["[ ]", "previous and next unit"],
  [`${MOD}J`, "jump between text and companion pane"],
]
