import type React from "react"
import { useCallback, useState } from "react"
import { readZoom } from "@/lib/zoom"

export interface PaneWidthRange {
  minimum: number
  maximum: number
}

interface PaneWidthOptions {
  storageKey: string
  range: PaneWidthRange
  /** Asked for while the reader has not chosen one. */
  defaultWidth: () => number
  /** Which edge of the window the pane is against. A pane on the start edge
      grows as the pointer moves away from it and one on the end edge grows as
      the pointer moves back, which is the only thing the two differ by. */
  edge: "start" | "end"
}

export interface PaneWidth {
  width: number
  beginResize: (event: React.PointerEvent) => void
  adjust: (delta: number) => void
  /** Back to the width it has when the reader has chosen none. */
  reset: () => void
}

/**
 * A remembered, draggable width for a pane against one edge of the window.
 *
 * Shared rather than written twice because of what the gesture has to get right:
 * a resize used to end only on pointerup, and when the browser or the OS took
 * the gesture away instead - a pointercancel - the move listener stayed attached
 * and the body kept its drag styles. The pane followed the mouse with no button
 * held, the col-resize cursor was stuck over the whole window and text could not
 * be selected, with nothing but a reload to get out of it. A second copy of that
 * is a second chance to lose the lesson.
 */
export function usePaneWidth({ storageKey, range, defaultWidth, edge }: PaneWidthOptions): PaneWidth {
  const clamp = useCallback(
    (width: number) => Math.min(range.maximum, Math.max(range.minimum, width)),
    [range.maximum, range.minimum],
  )

  const [width, setWidth] = useState(() => {
    const stored = Number(localStorage.getItem(storageKey))
    return Number.isFinite(stored) && stored > 0 ? clamp(stored) : clamp(defaultWidth())
  })

  const setAndStore = useCallback((nextWidth: number) => {
    const next = clamp(nextWidth)
    setWidth(next)
    localStorage.setItem(storageKey, String(next))
  }, [clamp, storageKey])

  const beginResize = useCallback((event: React.PointerEvent) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = width
    const towardsWider = edge === "start" ? 1 : -1
    // The pointer moves in the screen's pixels and the pane is sized in its own,
    // which zoom draws larger: the edge follows the pointer only once divided.
    const zoom = readZoom()
    const widthAt = (clientX: number) => startWidth + ((clientX - startX) / zoom) * towardsWider
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    const move = (moveEvent: PointerEvent) => setWidth(clamp(widthAt(moveEvent.clientX)))
    // Every way the gesture can end runs this, cancellation included.
    const release = () => {
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", release)
    }
    const stop = (upEvent: PointerEvent) => {
      // A press that moved nothing chose no width.
      if (upEvent.clientX !== startX) setAndStore(widthAt(upEvent.clientX))
      release()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", stop)
    window.addEventListener("pointercancel", release)
  }, [clamp, edge, setAndStore, width])

  const reset = () => {
    localStorage.removeItem(storageKey)
    setWidth(clamp(defaultWidth()))
  }

  return { width, beginResize, adjust: (delta: number) => setAndStore(width + delta), reset }
}
