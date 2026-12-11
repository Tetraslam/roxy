# roxy

Local-first, file-backed mathematical and scientific learning & research studio — Typst monographs, runnable Python verification labs (`uv`), dual-tier generative UI widgets (structured JSON + bespoke HTML/Canvas/WebGL), arXiv PDF/TeX reader, and cache-safe OpenCode collaboration.

## Architecture

- **Plain files are the contract** (`~/study` by default): `frontier.toml`, shared `lib/roxy.typ`, and `units/<track>/<slug>/{unit.toml, notes.typ, lab.py, widgets/, sources/}`.
- **`roxyd` (`127.0.0.1:4732`)**: Rust Axum + SQLite WAL/FTS5 daemon, `notify` file watcher, live cached `typst` SVG compilation (light & dark themes + spoiler-protected `#hint`/`#derivation` folds), `uv` lab runner (`ROXY_CHECK::` verification assertions), arXiv fetcher, and embedded Web Studio.
- **`roxy` CLI**: `--json` everywhere (`frontier`, `ls`, `show`, `status`, `render`, `run`, `arxiv`, `context`, `handoff`, `app` chromeless desktop mode, `open`).
- **Cache-safe OpenCode skill (`skill/roxy/SKILL.md`)**: pulls `roxy context --json` and `roxy frontier --json` on demand without busting system-prompt caches; defaults to Type-2-fun advisor / counterexample mode.

## Build & Run

```sh
./scripts/check
cargo build --release --bin roxy --bin roxyd
roxy init --workspace ~/study
roxyd &
roxy app          # chromeless desktop window (or `roxy open` for browser)
```
