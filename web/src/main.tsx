import "@fontsource-variable/inter"
import "@fontsource-variable/source-serif-4"
import "@fontsource/commit-mono/400.css"
import "@fontsource/commit-mono/700.css"
import "@fontsource/shippori-mincho-b1/700.css"
import "@fontsource/shippori-mincho-b1/800.css"
import { NuqsAdapter } from "nuqs/adapters/react"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import "./index.css"

const root = document.getElementById("root")
if (root) {
  createRoot(root).render(
    <StrictMode>
      <NuqsAdapter>
        <App />
      </NuqsAdapter>
    </StrictMode>,
  )
}
