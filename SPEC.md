# roxy — Specification (v0.1)

Local-first, file-backed mathematical and scientific learning & research studio designed for Type 2 fun, zero gamification, Typst-native exposition, runnable Python verification labs, dual-tier generative UI widgets, and hyperfluent OpenCode collaboration.

## Core Principles

1. **Files are the contract**: every workspace is a plain git directory (`~/study` by default). Notes are standalone valid Typst (`.typ`), labs are standard Python (`.py`, run via `uv`), widgets are declarative JSON (`*.json`) or sandboxed HTML (`*.html`), and primary sources are local PDFs / arXiv `.tex` bundles.
2. **Dense by default, zoom on demand**: `frontier.toml` + per-unit `unit.toml` track earned mastery (`unseen | reading | exercised | proven`) and prerequisite edges so agents never over-explain below your frontier or gloss over missing prerequisites.
3. **Real Type 2 fun**: zero XP, zero streaks, zero confetti. Progress is anchored to unyielding verification (runnable numerical/property checks in `lab.py`, optional Lean 4 proofs in Phase 2, and adversarial counterexample review with OpenCode).
4. **Cache-safe OpenCode collaboration**: `roxyd` exposes live focus state via `GET /api/context` and CLI `roxy context --json`. OpenCode pulls context on demand via tool calls or explicit turn handoff — never mutating the system prompt prefix.
5. **Dual-tier embeddable widgets**:
   - **Structured (`widgets/*.json`)**: declarative interactive sliders + expression-driven `uPlot` curves, matrices, and live metrics for concise, guaranteed Tufte quality.
   - **Freeform (`widgets/*.html`)**: standalone sandboxed HTML/Canvas2D/SVG/WebGL visualizations with a `window.roxy` bridge (theme tokens, lab JSON outputs, auto-resize).

## Workspace Layout (`~/study`)

```
~/study/
  frontier.toml                 # tracks metadata + optional extra concept edges
  lib/roxy.typ                  # shared Typst monograph styling & macros (#theorem, #problem, #hint, #derivation)
  units/
    <track>/<slug>/
      unit.toml                 # id, title, track, status, prereqs, tags, papers, widgets
      notes.typ                 # valid Typst document
      lab.py                    # runnable Python verification script (`ROXY_CHECK::` lines + JSON/plots)
      widgets/
        *.json                  # structured generative-UI specs
        *.html                  # freeform bespoke interactive visualizations
      sources/
        *.pdf, arxiv-<id>/      # pulled papers & arXiv TeX sources
```

## Local Daemon (`roxyd`, `127.0.0.1:4732`)

- SQLite WAL + FTS5 index at `~/.local/share/roxy/index.db`
- Typst SVG cache at `~/.cache/roxy/svg/` (keyed by content hash + theme + revealed hint indices)
- `notify` file watcher pushing SSE events on `GET /api/events`

### Frozen HTTP API (v0.1)

- `GET /api/health`
- `GET /api/frontier` — tracks, units, prerequisite edges, mastery summary
- `GET /api/units` — list units (optional `?track=`, `?status=`, `?q=` FTS5 search)
- `GET /api/units/{*id}` — full unit detail (metadata, `notes.typ`, `lab.py`, widgets list, sources, last lab run, hints/derivations count)
- `PUT /api/units/{*id}/file` — save `notes.typ`, `lab.py`, `unit.toml`, or a widget file
- `PATCH /api/units/{*id}/status` — update mastery status (`unseen | reading | exercised | proven`)
- `GET /api/units/{*id}/render?theme=light|dark&reveal=0,1` — compile `notes.typ` via `typst` to vector SVGs (or structured compile diagnostics)
- `POST /api/units/{*id}/run` — execute `lab.py` via `uv run` (or `python3`), capture stdout/stderr, parse `ROXY_CHECK::` assertions and saved output artifacts
- `GET /api/units/{*id}/widget/{name}` — serve structured JSON or freeform HTML widget
- `GET /api/units/{*id}/asset/{*path}` — serve lab output plots or local PDF/TeX sources
- `POST /api/units/{*id}/arxiv` — fetch arXiv PDF + `.tex` source tarball into `sources/`
- `GET /api/context` / `POST /api/context` — read/update current active studio focus (unit, file, line, selection, active tab, last lab summary)
- `POST /api/handoff` — generate a cache-safe advisor prompt (and optionally emit `roxy.handoff` to `eventsd`)
- `GET /api/events` — Server-Sent Events stream (`workspace_changed`, `lab_finished`, `context_updated`)
