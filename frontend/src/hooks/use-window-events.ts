import { useEffect } from "react"

import { ConsumeLaunchPath } from "../../wailsjs/go/main/App"
import { EventsOn, WindowToggleMaximise } from "../../wailsjs/runtime/runtime"

/** What the window itself asks of the app: a double-click on the title row
    maximises, Finder hands over a file, and the native close asks first. */
export function useWindowEvents(
  openFile: (path: string) => Promise<unknown>,
  quitApplication: () => Promise<unknown>,
) {
  useEffect(() => {
    const toggleOnHeaderDoubleClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest(".drag-region")) return
      if (target.closest("button, input, a, [role='tab'], [role='separator']")) return
      WindowToggleMaximise()
    }
    window.addEventListener("dblclick", toggleOnHeaderDoubleClick)
    return () => window.removeEventListener("dblclick", toggleOnHeaderDoubleClick)
  }, [])

  useEffect(() => {
    const openPendingFile = async () => {
      const path = await ConsumeLaunchPath()
      if (path) await openFile(path)
    }
    const unsubscribeFileOpen = EventsOn("mdwn:file-open", () => void openPendingFile())
    const unsubscribeBeforeClose = EventsOn("mdwn:before-close", () => void quitApplication())
    void openPendingFile()
    return () => {
      unsubscribeFileOpen()
      unsubscribeBeforeClose()
    }
  }, [openFile, quitApplication])
}
