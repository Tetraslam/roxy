# roxy

[![CI](https://github.com/Tetraslam/roxy/actions/workflows/ci.yml/badge.svg)](https://github.com/Tetraslam/roxy/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Local-first, file-backed mathematical and scientific learning studio — built for Type 2 fun, zero gamification, live Typst monographs, runnable Python verification labs, inline generative UI widgets, arXiv papers, and live OpenCode collaboration.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/board-monograph.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/page-monograph.png">
  <img alt="roxy studio monograph with inline interactive math and architecture widgets" src="docs/screenshots/page-monograph.png">
</picture>

## What makes it work

One local Rust daemon (`roxyd` on `127.0.0.1:4732`) over a plain git workspace (`~/study`):

- **Live Typst monographs (HTML + MathML)**: edit `notes.typ` and watch reflowing math update as you type, in two deliberate themes — printed *page* and green-black *board* (`t`). Spoiler-protected `#hint` / `#derivation` folds hide even their own titles until unlocked; `#where` and on-demand `#symbols` keep notation clear without clutter.
- **Dual-tier inline widgets (`#widget("...")`)**: declarative `*.json` specs (sliders + hand-drawn SVG curves) for crisp routine plots, and sandboxed `*.html` Canvas/SVG/WebGL micro-apps for bespoke geometry and architecture diagrams.
- **Inline problem scratchpads & verification labs (`l`)**: write attempts right under every `#problem` (saved to `attempts/pN.md`), or edit `lab.py` (`uv run`) where real `ROXY_CHECK::` assertions turn green only when your math/code holds.

  ![roxy split lab view with monograph and failing verification checks](docs/screenshots/lab-split.png)

- **Live OpenCode session attachment (`c` / `a`)**: attaches directly to any running [OpenCode](https://opencode.ai) session via its local server API — highlight an equation or click `challenge` on a problem scratchpad to send straight to your chat with zero copy-paste and zero system-prompt cache busts. Includes [`skill/roxy/SKILL.md`](skill/roxy/SKILL.md) with an anti-spoiler pedagogy contract.
- **Papers (`p`) & Frontier (`g f`)**: pull arXiv PDFs + `.tex` sources directly into a unit (keeps PDF scroll/page alive across pane switches), and track earned mastery (`unseen → reading → exercised → proven`) across domain shelves and prerequisite rails.

  <details>
  <summary>Frontier contents page &amp; keyboard shortcuts</summary>

  ![roxy frontier contents page with domain shelves and prerequisite rails](docs/screenshots/frontier.png)

  | key | action |
  | --- | --- |
  | `l` / `p` / `e` | toggle lab, papers, or source/widget editor (`esc` or `⌘\` closes) |
  | `i` / `r` | focus open editor / run `lab.py` checks |
  | `a` / `c` | send to attached OpenCode chat / switch attached session |
  | `n` `N` / `s` / `t` | step spoiler folds / set mastery status / flip page ↔ board |
  | `g f` / `ctrl K` | frontier / command palette |

  </details>

## Install

Requires [Typst](https://typst.app) (`>= 0.15`) and [`uv`](https://docs.astral.sh/uv/) on `PATH`.

```sh
# macOS (Apple Silicon)
curl -fsSL https://github.com/Tetraslam/roxy/releases/download/v0.1.0/roxy-v0.1.0-aarch64-apple-darwin.tar.gz | tar -xz
mkdir -p ~/.local/bin && install -m 755 roxy-v0.1.0-aarch64-apple-darwin/roxy roxy-v0.1.0-aarch64-apple-darwin/roxyd ~/.local/bin/

# Linux (x86_64)
curl -fsSL https://github.com/Tetraslam/roxy/releases/download/v0.1.0/roxy-v0.1.0-x86_64-unknown-linux-gnu.tar.gz | tar -xz
mkdir -p ~/.local/bin && install -m 755 roxy-v0.1.0-x86_64-unknown-linux-gnu/roxy roxy-v0.1.0-x86_64-unknown-linux-gnu/roxyd ~/.local/bin/
```

```sh
roxy init --workspace ~/study && roxyd &
roxy app        # chromeless desktop window (or `roxy open` for browser)
```

## Plain-file contract

```
~/study/
  frontier.toml                           # tracks + domain shelves
  lib/roxy.typ                            # shared Typst HTML + PDF monograph library
  units/<track>/<slug>/
    unit.toml  notes.typ  lab.py          # metadata, monograph, verification checks
    attempts/  widgets/  sources/         # your proofs, json/html widgets, arXiv PDFs + TeX
```

<details>
<summary>Build from source &amp; spec</summary>

```sh
git clone https://github.com/Tetraslam/roxy.git && cd roxy
(cd web && pnpm install && pnpm run build)
cargo build --release --bin roxy --bin roxyd
```

Full API contract and design brief: [SPEC.md](SPEC.md) · [BRIEF.md](BRIEF.md). License: [MIT](LICENSE).

</details>
