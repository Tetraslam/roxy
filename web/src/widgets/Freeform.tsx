import { useEffect, useMemo, useRef, useState } from "react"
import { getPref, readTokens, setPref, useTheme } from "../lib/prefs"
import { buildSrcDoc, themeMessage } from "./bridge"

type Props = {
  /** stable identity, used to remember the figure's height between visits */
  id: string
  title: string
  rawHtml: string
  labData: Record<string, unknown>
}

/** A bespoke HTML widget in a sandboxed frame that follows the studio's theme. */
export function Freeform({ id, title, rawHtml, labData }: Props) {
  const frame = useRef<HTMLIFrameElement | null>(null)
  const theme = useTheme()
  // Reserve the height it had last time, so the text below doesn't jump on load.
  const [height, setHeight] = useState(() => Number(getPref(`wh.${id}`)) || 420)

  // The frame is rebuilt only when the widget's own source changes. Theme and
  // lab data arrive as messages, so a drag in progress survives both.
  const initial = useRef({ theme, labData })
  const srcDoc = useMemo(
    () => buildSrcDoc(rawHtml, initial.current.theme, readTokens(), initial.current.labData),
    [rawHtml],
  )

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return
      if (ev.data?.type === "roxy-widget-resize") {
        const h = Math.ceil(Number(ev.data.height))
        if (h >= 40 && h <= 2400) {
          setHeight(h)
          setPref(`wh.${id}`, String(h))
        }
      } else if (ev.data?.type === "roxy-widget-escape") {
        frame.current?.blur()
        document.querySelector<HTMLElement>("[data-reader]")?.focus()
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [id])

  useEffect(() => {
    initial.current.theme = theme
    frame.current?.contentWindow?.postMessage(themeMessage(theme, readTokens()), "*")
  }, [theme])

  useEffect(() => {
    initial.current.labData = labData
    frame.current?.contentWindow?.postMessage({ type: "roxy-lab", labData }, "*")
  }, [labData])

  return (
    <iframe
      ref={frame}
      className="wg-frame"
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      height={height}
      onLoad={() => frame.current?.contentWindow?.postMessage(themeMessage(getThemeNow(), readTokens()), "*")}
    />
  )
}

function getThemeNow() {
  return document.documentElement.dataset.theme === "board" ? "board" : "page"
}
