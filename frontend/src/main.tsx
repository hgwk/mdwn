import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { Language } from "../wailsjs/go/main/App"
import { TooltipProvider } from "@/components/ui/tooltip"
import { speak } from "@/lib/i18n"
import { applyLineWidth, readLineWidth } from "@/lib/line-width"
import { applyStoredTheme } from "@/lib/theme"
import { applyZoom, readZoom } from "@/lib/zoom"
import "@/index.css"

applyStoredTheme()
applyLineWidth(readLineWidth())
applyZoom(readZoom())

async function start() {
  // In English, rather than not at all.
  await Language().then(speak).catch(() => {})
  // After the language: its modules make tables of words as they load.
  const { App } = await import("@/app")
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <TooltipProvider>
        <App />
      </TooltipProvider>
    </StrictMode>,
  )
}

void start()
