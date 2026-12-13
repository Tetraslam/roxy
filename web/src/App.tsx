import { useEffect } from "react"
import { Toaster } from "sonner"
import { api } from "./lib/api"
import { useKeys } from "./lib/keys"
import { useTheme } from "./lib/prefs"
import { connectEvents, keys, useQuery } from "./lib/query"
import { useRoute } from "./lib/router"
import { Palette } from "./ui/Palette"
import { palette } from "./ui/paletteStore"
import { FrontierView } from "./views/FrontierView"
import { UnitView } from "./views/UnitView"

export function App() {
  const route = useRoute()
  const theme = useTheme()
  const frontier = useQuery(keys.frontier, api.frontier)
  const unitId = route.unitId
  const unit = useQuery(unitId ? keys.unit(unitId) : null, () => api.unit(unitId as string))

  useEffect(connectEvents, [])
  useKeys({ "mod+k": () => palette.toggle() })

  return (
    <>
      {unitId ? (
        <UnitView key={unitId} route={route} frontier={frontier.data} unit={unit.data} error={unit.error} />
      ) : (
        <FrontierView frontier={frontier.data} error={frontier.error} />
      )}
      <Palette frontier={frontier.data} unit={unitId ? unit.data : undefined} />
      <Toaster
        theme={theme === "board" ? "dark" : "light"}
        position="bottom-center"
        toastOptions={{ unstyled: true, className: "toast" }}
      />
    </>
  )
}
