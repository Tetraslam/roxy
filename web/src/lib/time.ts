import { useEffect, useState } from "react"

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 45) return "just now"
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  const d = Math.round(s / 86400)
  return d === 1 ? "yesterday" : `${d} days ago`
}

/** A relative time that keeps itself current. */
export function useAgo(iso: string | null | undefined): string | null {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!iso) return
    const id = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(id)
  }, [iso])
  return iso ? ago(iso) : null
}

export function duration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}
