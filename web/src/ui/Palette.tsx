import { Command } from "cmdk"
import { useEffect, useState } from "react"
import { type Frontier, MASTERY, type UnitDetail } from "../lib/api"
import { getTheme, setPref, usePref } from "../lib/prefs"
import { go, type Pane, setPane, useRoute } from "../lib/router"
import { runLab } from "../lib/session"
import { ask, flipTheme, MODES, setStatus } from "./actions"
import { Kbd, MasteryMark, MOD } from "./bits"
import { palette, usePalette } from "./palette"

const PANE_ITEMS: { pane: Pane; label: string; key: string }[] = [
  { pane: "source", label: "edit source", key: "e" },
  { pane: "lab", label: "open lab", key: "l" },
  { pane: "papers", label: "open papers", key: "p" },
  { pane: "widgets", label: "open widget bench", key: "w" },
]

type Props = { frontier: Frontier | undefined; unit: UnitDetail | undefined }

/** Every action in the studio, one keystroke away. Also where the keys are listed. */
export function Palette({ frontier, unit }: Props) {
  const { open, page } = usePalette()
  const route = useRoute()
  const [query, setQuery] = useState("")
  const vim = usePref("vim") === "on"
  const unitId = route.unitId

  // biome-ignore lint/correctness/useExhaustiveDependencies: clear the field whenever the page changes or it reopens
  useEffect(() => setQuery(""), [open, page])

  const done = (fn: () => void) => () => {
    palette.close()
    fn()
  }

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
        {page !== "root" && <span className="cmd-crumb">{page === "ask" ? "ask opencode" : "status"}</span>}
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={
            page === "ask"
              ? "a note to send along (optional)"
              : page === "status"
                ? "where is this unit, honestly"
                : "go to a unit or do something"
          }
        />
      </div>
      <Command.List>
        <Command.Empty>nothing matches.</Command.Empty>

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
          <Command.Group>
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
                  <span>ask opencode</span>
                  <Kbd>a</Kbd>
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
  ["j k", "scroll, or move through the frontier"],
  ["n N", "next and previous fold"],
  ["[ ]", "previous and next unit"],
  [`${MOD}J`, "move between the text and the pane"],
  [`${MOD}S`, "save now (it saves on its own too)"],
  ["/", "search the frontier"],
]
