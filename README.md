# roxy

Local-first, file-backed mathematical and scientific learning & research studio — Typst monographs, runnable Python verification labs (`uv`), dual-tier generative UI widgets (structured JSON + bespoke HTML/Canvas/WebGL), arXiv PDF/TeX reader, and cache-safe OpenCode collaboration.

## Architecture

- **Plain files are the contract** (`~/study` by default): `frontier.toml`, shared `lib/roxy.typ`, and `units/<track>/<slug>/{unit.toml, notes.typ, lab.py, widgets/, sources/}`.
- **`roxyd` (`127.0.0.1:4732`)**: Rust Axum + SQLite WAL/FTS5 daemon, `notify` file watcher, live cached `typst` SVG compilation (light & dark themes + spoiler-protected `#hint`/`#derivation` folds), `uv` lab runner (`ROXY_CHECK::` verification assertions), arXiv fetcher, and embedded Web Studio.
- **`roxy` CLI**: `--json` everywhere (`frontier`, `ls`, `show`, `status`, `render`, `run`, `arxiv`, `context`, `handoff`, `app` chromeless desktop mode, `open`).
- **Cache-safe OpenCode skill (`skill/roxy/SKILL.md`)**: pulls `roxy context --json` and `roxy frontier --json` on demand without busting system-prompt caches; defaults to Type-2-fun advisor / counterexample mode.

## Studio

One screen per unit: the monograph, with its widgets, hints and checks in the flow. Everything else opens beside it on a key and closes on `esc`.

| key | does |
| --- | --- |
| `e` `l` `p` `w` | source, lab, papers, widget bench |
| `r` | run the checks |
| `a` | ask opencode (advisor, challenge, zoom, widget); copies a prompt |
| `s` | set mastery status |
| `n` `N` | next and previous hint or derivation; `enter` opens it |
| `j` `k` `d` `u` `g g` `G` | scroll |
| `[` `]` | previous and next unit |
| `g f` | frontier |
| `t` | switch between the page and the board |
| `ctrl K` | everything, and the full list of keys |
| `ctrl J` | move focus between the text and the pane |

Edits save themselves and the text recompiles as you type. Files changed on disk (by opencode, say) appear without a reload.

## Stack

Following [tetrastack](https://github.com/tetraslam/tetrastack); the look is in `BRIEF.md`.

- vite, react 19, tailwind 4 (tokens in css variables), pnpm, biome and oxlint
- cmdk for the palette, sonner for toasts, zod at the api boundary
- stix two text and stix two math for reading, inter for ui, commit mono for code, all through fontsource
- not in tetrastack: codemirror 6 (with `@replit/codemirror-vim`) because the studio needs a real code editor and the stack lists none. plots are hand-drawn svg, so there is no chart library.
- typst's html target does the document; rust (axum, rusqlite) does the daemon

## Build & Run

```sh
./scripts/check
cargo build --release --bin roxy --bin roxyd
roxy init --workspace ~/study
roxyd &
roxy app          # chromeless desktop window (or `roxy open` for browser)
```
