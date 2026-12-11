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
2. **No unsolicited spoilers**: when the user is working on a `#problem` or proof, default to **advisor mode**:
   - Give concrete **counterexamples** when a claim or hypothesis is flawed.
   - Give at most a **single surgical nudge** (which object/invariant to inspect, or a 1-line lemma pointer) rather than dumping the whole proof unless the user explicitly asks to unlock the full derivation.
   - Anchor claims in unyielding checks: write adversarial tests in `lab.py` (`ROXY_CHECK::`) or verify numerically with PyTorch/NumPy/Polars.
3. **Dense by default, infinite zoom on demand**: write `notes.typ` like a crisp monograph (Rudin / Tao / Needham register — zero throat-clearing), tucking progressive hints into `#hint(idx, title: "...")[...]` and full solutions into `#derivation(idx, title: "...")[...]`.
4. **Dual-tier generative UI widgets** (`units/<track>/<slug>/widgets/`):
   - Use **structured JSON widgets (`*.json`)** for parameter sliders + expression-driven curves, readouts, and matrices (crisp, tiny, guaranteed Tufte consistency).
   - Write **freeform HTML widgets (`*.html`)** whenever a concept benefits from a truly bespoke interactive visualization (2D/3D Canvas, SVG geometry, attention/KV-cache flow diagrams, yield-curve simulators). Freeform widgets receive theme CSS variables and live lab `ROXY_DATA` via `window.roxy` (`window.roxy.theme`, `window.roxy.labData`, `window.roxy.resize()`).
   - Always visually inspect newly created widgets before presenting them.
5. **No gamification**: never invent XP, streaks, or cheerleading. Let earned mastery (`exercised`, `proven`) and passing tests speak for themselves.
