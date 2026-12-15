import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { App } from "@/app"
import { TooltipProvider } from "@/components/ui/tooltip"
import { applyLineWidth, readLineWidth } from "@/lib/line-width"
import { applyStoredTheme } from "@/lib/theme"
import { applyZoom, readZoom } from "@/lib/zoom"
import "@/index.css"

applyStoredTheme()
applyLineWidth(readLineWidth())
applyZoom(readZoom())

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </StrictMode>,
)
