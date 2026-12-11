import { useEffect, useMemo, useRef, useState } from "react"

interface FreeformWidgetProps {
  title: string
  rawHtml: string
  dark: boolean
  labData: Record<string, unknown>
}

export function FreeformWidget({ title, rawHtml, dark, labData }: FreeformWidgetProps) {
  const [height, setHeight] = useState(380)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const widgetId = useMemo(() => `rw-${Math.random().toString(36).slice(2, 10)}`, [])

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === "roxy-widget-resize" && ev.data?.id === widgetId) {
        const h = Number(ev.data.height)
        if (Number.isFinite(h) && h >= 140 && h <= 1200) {
          setHeight(Math.ceil(h))
        }
      }
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
  }, [widgetId])

  const srcDoc = useMemo(() => {
    const tokens = dark
      ? {
          canvas: "#111317",
          surface: "#171a20",
          raised: "#1d2129",
          ink: "#e6e4de",
          muted: "#8d93a3",
          border: "#2a2f3a",
          accent: "#e86a42",
          blue: "#6ea4e8",
          ok: "#5fb882",
        }
      : {
          canvas: "#f8f6f1",
          surface: "#f1eee6",
          raised: "#fdfcf9",
          ink: "#1b1a17",
          muted: "#6d685d",
          border: "#dcd6c8",
          accent: "#c84b28",
          blue: "#234b7a",
          ok: "#256f46",
        }

    const bridge = `<style>
:root {
  --canvas: ${tokens.canvas};
  --surface: ${tokens.surface};
  --surface-raised: ${tokens.raised};
  --ink: ${tokens.ink};
  --ink-muted: ${tokens.muted};
  --border: ${tokens.border};
  --accent: ${tokens.accent};
  --blue: ${tokens.blue};
  --ok: ${tokens.ok};
}
html, body {
  margin: 0;
  padding: 0;
  background: var(--surface-raised);
  color: var(--ink);
  font-family: system-ui, -apple-system, sans-serif;
}
</style>
<script>
window.roxy = {
  theme: ${JSON.stringify(dark ? "dark" : "light")},
  tokens: ${JSON.stringify(tokens)},
  labData: ${JSON.stringify(labData)},
  resize: function(h) {
    var height = h || Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    window.parent.postMessage({ type: "roxy-widget-resize", id: ${JSON.stringify(widgetId)}, height: height }, "*");
  }
};
window.addEventListener("load", function() { setTimeout(function() { window.roxy.resize(); }, 60); });
</script>`

    if (rawHtml.includes("</head>")) {
      return rawHtml.replace("</head>", `${bridge}</head>`)
    }
    return `<!doctype html><html><head><meta charset="utf-8">${bridge}</head><body>${rawHtml}</body></html>`
  }, [rawHtml, dark, labData, widgetId])

  return (
    <section
      className="overflow-hidden rounded-[4px] border bg-[var(--surface-raised)]"
      style={{ borderColor: "var(--border)" }}
    >
      <div
        className="flex items-center justify-between border-b px-3.5 py-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <h3 className="text-[12.5px] font-semibold text-[var(--ink)]">{title}</h3>
        <span className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
          bespoke widget
        </span>
      </div>
      <iframe
        ref={iframeRef}
        title={title}
        srcDoc={srcDoc}
        sandbox="allow-scripts"
        style={{ height: `${height}px` }}
        className="block w-full border-0"
      />
    </section>
  )
}
