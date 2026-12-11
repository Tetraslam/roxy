// What a freeform widget gets from the studio: theme tokens as CSS variables,
// the studio's fonts, a few base styles, and `window.roxy`.
//
//   window.roxy.theme     "page" | "board"
//   window.roxy.tokens    resolved colours, for canvas drawing
//   window.roxy.labData   the unit's last ROXY_DATA
//   window.roxy.resize()  report a new height (also automatic)
//   "roxy:theme" / "roxy:lab" events on window when either changes
import commitMono from "@fontsource/commit-mono/files/commit-mono-latin-400-normal.woff2?url"
import stixMath from "@fontsource/stix-two-math/files/stix-two-math-latin-400-normal.woff2?url"
import stixItalic from "@fontsource/stix-two-text/files/stix-two-text-latin-400-italic.woff2?url"
import stixText from "@fontsource/stix-two-text/files/stix-two-text-latin-400-normal.woff2?url"
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url"
import type { Theme } from "../lib/prefs"

export type Tokens = Record<string, string>

function vars(t: Tokens): Record<string, string> {
  return {
    "--paper": t.paper,
    "--sunk": t.sunk,
    "--rule": t.rule,
    "--rule-strong": t.ruleStrong,
    "--ink": t.ink,
    "--ink-2": t.ink2,
    "--ink-3": t.ink3,
    "--accent": t.accent,
    "--mark": t.mark,
    "--blue": t.blue,
    "--red": t.red,
    "--green": t.green,
    // names the first generation of widgets used
    "--canvas": t.paper,
    "--surface": t.sunk,
    "--surface-raised": t.paper,
    "--ink-muted": t.ink2,
    "--border": t.rule,
    "--ok": t.green,
  }
}

/** Token object as widgets read it, including the older key names. */
export function widgetTokens(t: Tokens): Tokens {
  return {
    ...t,
    canvas: t.paper,
    surface: t.sunk,
    raised: t.paper,
    muted: t.ink2,
    border: t.rule,
    ok: t.green,
  }
}

const KIT = `
*, *::before, *::after { box-sizing: border-box; }
html { background: transparent; }
body {
  margin: 0; padding: 0; background: transparent; color: var(--ink);
  font: 13px/1.45 var(--font-ui); -webkit-font-smoothing: antialiased; overflow: hidden;
}
button {
  font: inherit; font-size: 12.5px; color: var(--ink-2); background: none; border: 0;
  border-bottom: 1px solid transparent; padding: 3px 0; margin: 0 18px 0 0; cursor: pointer;
  transition: color 140ms cubic-bezier(.2,.8,.2,1);
}
button:hover { color: var(--ink); }
button:focus-visible { outline: none; background: var(--mark); box-shadow: 0 0 0 3px var(--mark); color: var(--ink); }
button.active, button[aria-pressed="true"] { color: var(--ink); border-bottom-color: var(--ink); }
canvas, svg { display: block; max-width: 100%; }
.rx-row { display: flex; flex-wrap: wrap; align-items: baseline; }
.rx-label { font-size: 12px; color: var(--ink-3); }
.rx-readout { display: grid; grid-template-columns: 1fr auto; gap: 3px 16px; margin: 0; font-size: 12.5px; }
.rx-readout dt { color: var(--ink-2); }
.rx-readout dd { margin: 0; text-align: right; font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
.rx-caption { font-family: var(--font-read); font-size: 15px; line-height: 1.5; color: var(--ink-2); margin: 12px 0 0; }
.rx-mono { font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
`

export function buildSrcDoc(rawHtml: string, theme: Theme, tokens: Tokens, labData: unknown): string {
  const origin = window.location.origin
  const css = Object.entries(vars(tokens))
    .map(([k, v]) => `${k}: ${v};`)
    .join(" ")
  const head = `<meta charset="utf-8">
<style>
@font-face { font-family: "Inter Variable"; font-weight: 100 900; font-display: block; src: url(${origin}${inter}) format("woff2"); }
@font-face { font-family: "Commit Mono"; font-weight: 400; font-display: block; src: url(${origin}${commitMono}) format("woff2"); }
@font-face { font-family: "STIX Two Text"; font-weight: 400; font-display: block; src: url(${origin}${stixText}) format("woff2"); }
@font-face { font-family: "STIX Two Text"; font-weight: 400; font-style: italic; font-display: block; src: url(${origin}${stixItalic}) format("woff2"); }
@font-face { font-family: "STIX Two Math"; font-weight: 400; font-display: block; src: url(${origin}${stixMath}) format("woff2"); }
:root:root {
  color-scheme: ${theme === "board" ? "dark" : "light"};
  --font-ui: "Inter Variable", system-ui, sans-serif;
  --font-mono: "Commit Mono", ui-monospace, monospace;
  --font-read: "STIX Two Text", Georgia, serif;
  --font-math: "STIX Two Math", "STIX Two Text", serif;
  ${css}
}
${KIT}
</style>
<script>
(function () {
  var roxy = window.roxy = {
    theme: ${JSON.stringify(theme)},
    tokens: ${JSON.stringify(widgetTokens(tokens))},
    labData: ${JSON.stringify(labData ?? {}).replace(/</g, "\\u003c")},
    resize: function (h) {
      var height = h || Math.ceil(document.documentElement.getBoundingClientRect().height);
      parent.postMessage({ type: "roxy-widget-resize", height: height }, "*");
    }
  };
  window.addEventListener("message", function (ev) {
    var d = ev.data || {};
    if (d.type === "roxy-theme") {
      roxy.theme = d.theme; roxy.tokens = d.tokens;
      var root = document.documentElement;
      root.style.colorScheme = d.theme === "board" ? "dark" : "light";
      for (var k in d.vars) root.style.setProperty(k, d.vars[k]);
      window.dispatchEvent(new CustomEvent("roxy:theme"));
    } else if (d.type === "roxy-lab") {
      roxy.labData = d.labData;
      window.dispatchEvent(new CustomEvent("roxy:lab"));
    }
  });
  window.addEventListener("DOMContentLoaded", function () {
    new ResizeObserver(function () { roxy.resize(); }).observe(document.documentElement);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { window.dispatchEvent(new CustomEvent("roxy:theme")); });
  });
  window.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") parent.postMessage({ type: "roxy-widget-escape" }, "*");
  });
})();
</script>`
  if (/<head[^>]*>/i.test(rawHtml)) return rawHtml.replace(/<head[^>]*>/i, (m) => `${m}${head}`)
  return `<!doctype html><html><head>${head}</head><body>${rawHtml}</body></html>`
}

export function themeMessage(theme: Theme, tokens: Tokens) {
  return { type: "roxy-theme", theme, tokens: widgetTokens(tokens), vars: vars(tokens) }
}
