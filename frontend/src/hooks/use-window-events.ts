import { useEffect, useRef } from "react"

import { ConsumeLaunchPath } from "../../wailsjs/go/main/App"
import { EventsOn, WindowShow, WindowToggleMaximise, WindowUnminimise } from "../../wailsjs/runtime/runtime"

/** What the window itself asks of the app: a double-click on the title row
    maximises, Finder hands over files, and the native close asks first. */
export function useWindowEvents(
  openFile: (path: string) => Promise<unknown>,
  quitApplication: () => Promise<unknown>,
  asking: boolean,
) {
  /** Files wait for the one before them: opening one can ask a question. */
  const opening = useRef<Promise<unknown>>(Promise.resolve())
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
    const openPending = async () => {
      for (let path = await ConsumeLaunchPath(); path; path = await ConsumeLaunchPath()) await openFile(path)
    }
    const openPendingFiles = () => { opening.current = opening.current.then(openPending).catch(() => {}) }
    const unsubscribeFileOpen = EventsOn("mdwn:file-open", openPendingFiles)
    const unsubscribeBeforeClose = EventsOn("mdwn:before-close", () => void quitApplication())
    openPendingFiles()
    return () => {
      unsubscribeFileOpen()
      unsubscribeBeforeClose()
    }
  }, [openFile, quitApplication])

  // Quitting is asked for from the Dock or by a log out as well, and the
  // question about unsaved changes may be in a window nobody is looking at.
  useEffect(() => {
    if (!asking) return
    WindowUnminimise()
    WindowShow()
  }, [asking])
}
