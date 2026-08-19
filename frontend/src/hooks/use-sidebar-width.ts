import type React from "react"
import { useCallback, useState } from "react"

const storageKey = "mdwn.sidebar-width"
const minimumWidth = 196
const maximumWidth = 420
const defaultWidth = 256

function clamp(width: number) {
  return Math.min(maximumWidth, Math.max(minimumWidth, width))
}

function initialWidth() {
  const stored = Number(localStorage.getItem(storageKey))
  return Number.isFinite(stored) && stored > 0 ? clamp(stored) : defaultWidth
}

export function useSidebarWidth() {
  const [width, setWidth] = useState(initialWidth)

  const setAndStore = useCallback((nextWidth: number) => {
    const next = clamp(nextWidth)
    setWidth(next)
    localStorage.setItem(storageKey, String(next))
  }, [])

  const beginResize = useCallback((event: React.PointerEvent) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = width
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    const move = (moveEvent: PointerEvent) => setWidth(clamp(startWidth + moveEvent.clientX - startX))
    // Every way the gesture can end runs this, cancellation included. Listening
    // for pointerup alone left the sidebar following a pointer with no button
    // held, the col-resize cursor stuck over the whole window and text
    // unselectable, with nothing short of a reload to get out of it.
    const release = () => {
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", release)
    }
    const stop = (upEvent: PointerEvent) => {
      setAndStore(startWidth + upEvent.clientX - startX)
      release()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", stop)
    window.addEventListener("pointercancel", release)
  }, [setAndStore, width])

  return {
    width,
    beginResize,
    adjust: (delta: number) => setAndStore(width + delta),
  }
}
