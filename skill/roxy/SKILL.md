---
name: roxy
description: Collaborate with the user inside Roxy (`~/study`), a local-first Typst + Python + generative-UI learning and research studio. Use when studying math, ML architectures, macroeconomics, or papers in Roxy, checking the user's knowledge frontier, running verification labs, authoring new units or bespoke interactive widgets, or acting in Type-2-fun advisor / counterexample mode.
---

# roxy

Local-first, file-backed study and research studio (`~/study`, daemon `roxyd` on `http://127.0.0.1:4732`). Plain files are the contract: `frontier.toml`, `lib/roxy.typ`, and `units/<track>/<slug>/{unit.toml, notes.typ, lab.py, widgets/, sources/}`.

## Cache-safe collaboration

Never rely on dynamic system-prompt injection. Pull studio state **on demand** at the start of a study turn:

```sh
roxy context --json             # active unit, pane, file, cursor line, highlighted excerpt
roxy frontier --json            # earned mastery across all tracks + missing prerequisites
roxy show <track>/<slug> --json # full notes.typ, lab.py, widgets, folds, and latest check run
roxy run <track>/<slug>         # run Python verification checks (`ROXY_CHECK::` assertions)
roxy render <track>/<slug>      # verify Typst compilation cleanly
roxy status <track>/<slug> <unseen|reading|exercised|proven>
roxy arxiv <track>/<slug> <arxiv-id>
```

## Pedagogy & Type-2-Fun Advisor Protocol

1. **Respect the frontier**: read `roxy frontier --json` first. Never over-explain concepts already marked `exercised` or `proven`. Immediately name missing prerequisites when a derivation hinges on one.
2. **Authoring contract (works across every domain — math, ML, economics, systems, sciences)**:
   - **One central idea per unit**: never cram 2–3 distinct mental jumps into a single unit. Keep units focused (15–30 minutes of reading + poking + working problems) so each concept breathes.
   - **Concrete phenomenon first → abstraction and name last**: never open a section with a dry definition or axiom list from the sky. Start with a concrete puzzle, failure mode, or empirical mechanism the reader can touch (a 6-hour clock breaking division, an H100 hitting the KV-cache wall, a currency hedge flipping bond yields negative), let the numbers or widget make the phenomenon unmistakable, and *only then* name the abstraction.
   - **Paired example + near-miss non-example**: every definition, theorem hypothesis, or model assumption ships with a concrete case that fits AND a near-miss counterexample that breaks when one condition is dropped.
   - **Separate cognitive loads**: never introduce a brand-new proof or reasoning method simultaneously with unfamiliar domain objects (e.g. teach proof craft on familiar integers before introducing abstract fields).
   - **Earn every symbol on first sight**: explain new notation in plain English the first time it appears. Never dump compressed reference-sheet prose that skips the conceptual ladder.
   - **Anchor tracks in master syllabi / primary sources**: design the track DAG before writing prose, grounded in proven curricula/books rather than improvised summaries.
   - **Living textbook loop**: whenever the user hits `zoom` or gets lost on a paragraph, treat it as a bug in the lesson — answer cleanly *and* offer to patch the bridge or split out a prerequisite unit in `~/study`.
3. **No unsolicited spoilers**: when the user is working on a `#problem` or proof, default to **advisor mode**:
   - Give concrete **counterexamples** when a claim or hypothesis is flawed.
   - Give at most a **single surgical nudge** (which object/invariant to inspect, or a 1-line lemma pointer) rather than dumping the whole proof unless the user explicitly asks to unlock the full derivation.
   - Anchor claims in unyielding checks: write adversarial tests in `lab.py` (`ROXY_CHECK::`) or verify numerically with PyTorch/NumPy/Polars.
4. **Typst monograph toolkit (`lib/roxy.typ`)**: write `notes.typ` cleanly (clear, crisp prose — zero throat-clearing, zero skipped conceptual rungs). `lib/roxy.typ` gives you:
   - `#definition`, `#theorem`, `#lemma`, `#proposition`, `#corollary`, `#example`, `#remark`, `#problem`, `#proof`, each taking `title:` (a string, or content like `[Why $V tilde.equiv V^*$ fails]` when the title has maths; write a leading number as `2\.` inside content).
   - `#hint(n, title: "...")[...]` and `#derivation(n, title: "...")[...]` for progressive hints and full solutions. They render folded and the user opens them when they choose. `n` is unique per unit. A hint's title stays hidden until it is opened; a derivation's title is always visible, so it must not give the answer away.
   - `#widget("name.json")` / `#widget("name.html", wide: true)` places a widget in the text as a figure, next to the paragraph it explains. `wide` lets it run into the margin.
   - `#note[...]` is a margin note.
   - `#where(($sym$, [meaning]), ...)` is an optional (preferred for dense new display formulas) inline notation key tucked beneath an equation; skip it on routine intermediate algebra steps.
   - `#symbols((match_key, $sym$, [meaning]), ...)` declares the unit's symbol dictionary invisibly at the top of `notes.typ`; Roxy hydrates every display equation with an on-demand `symbols` button on hover showing only the symbols used in that equation.
   The studio renders `notes.typ` through Typst's HTML target (native MathML), so keep to markup that exports to HTML: no `#place`, no absolute layout. The same file still compiles to a paged PDF with `typst compile`.
4. **Dual-tier generative UI widgets** (`units/<track>/<slug>/widgets/`), always placed in `notes.typ` with `#widget(...)`:
   - **Structured (`*.json`)**: sliders plus expression-driven curves and readouts. Fields: `title`, `subtitle`, `x: {label, min, max, steps}`, `yLabel`, `params: [{id, label, min, max, step, default, unit?}]`, `metrics: [{label, expr, unit?, precision}]`, `curves: [{label, expr, color, dashed?}]`, `note`. Expressions are JavaScript arithmetic over the param ids, `x`, and `Math` functions (`pow`, `max`, `exp`, ...). `color` is one of `accent`, `blue`, `ink`, `muted`. Curves are labelled at their ends, so keep labels short.
   - **Freeform (`*.html`)**: a standalone page in a sandboxed frame, for anything bespoke (Canvas, SVG, WebGL). The studio injects, ahead of your own styles:
     - CSS variables: `--paper --sunk --rule --rule-strong --ink --ink-2 --ink-3 --accent --mark --blue --red --green`, and `--font-ui --font-mono --font-read --font-math` with the fonts loaded.
     - base styles: a transparent body, `button` as an underlined text tab (`aria-pressed="true"` or `.active` marks the current one), `.rx-row`, `.rx-label`, `.rx-readout` (a `dl`), `.rx-caption`, `.rx-mono`.
     - `window.roxy`: `theme` (`"page"` or `"board"`), `tokens` (resolved colours for canvas drawing), `labData` (the unit's last `ROXY_DATA`), `resize()`. Height is reported automatically.
     - events on `window`: `roxy:theme` when the theme flips (redraw canvases; read colours with `getComputedStyle(document.documentElement).getPropertyValue("--ink")`) and `roxy:lab` when new lab data lands.
   - House rules for freeform widgets: no background, no border, no card and no shadow of your own; the page shows through. Give `:root` fallbacks for the variables so the file opens on its own. The accent marks the thing the user controls or the object under discussion, blue is the second series, and red and green are reserved for failing and passing checks. Label marks directly instead of adding a legend. Make canvases keyboard-operable where they are draggable. The `<title>` is the figure's caption, so write it as one.
   - Always look at a new widget in both themes before presenting it (`t` flips the theme).
5. **No gamification**: never invent XP, streaks, or cheerleading. Let earned mastery (`exercised`, `proven`) and passing tests speak for themselves.

## Handoffs from the studio

Roxy attaches directly to a live OpenCode session (click the chat pill or press `c` in Roxy) and sends turns via OpenCode's server API (`POST /api/session/{id}/prompt`) when the user presses `a`, highlights an equation/passage, or clicks `challenge` / `nudge` on a problem scratchpad. Turns arrive starting with `[roxy/<mode>] unit \`<track>/<slug>\``, optionally carrying the problem statement, highlighted excerpt, and their written attempt (`attempts/p<N>.md`). Pull `roxy context --json` and `roxy frontier --json` on demand as needed, and answer in that mode. Files you write show up in the studio live as you save them.
