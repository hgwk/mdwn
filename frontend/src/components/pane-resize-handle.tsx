import type React from "react"

import { cn } from "@/lib/utils"
import type { PaneWidthRange } from "@/hooks/use-pane-width"
import { t } from "@/lib/i18n"

interface PaneResizeHandleProps {
  label: string
  /** Which edge of the window the pane is against. The handle sits on the pane's
      inner side, and the arrow pointing towards the middle of the window widens
      it - the same meaning on either side. */
  edge: "start" | "end"
  width: number
  range: PaneWidthRange
  onPointerDown: (event: React.PointerEvent) => void
  onResizeBy: (delta: number) => void
  onReset: () => void
}

const step = 12

/**
 * The grab strip between a pane and the document, for both the sidebar and the
 * settings panel.
 *
 * Shared rather than written on each pane because the two disagree about which
 * arrow means wider, and a second copy is where that gets one of them backwards.
 * The range it announces is the range the width is clamped to, so what a screen
 * reader hears and what the drag will do are one thing.
 */
export function PaneResizeHandle({ label, edge, width, range, onPointerDown, onResizeBy, onReset }: PaneResizeHandleProps) {
  const wider = edge === "start" ? "ArrowRight" : "ArrowLeft"
  const narrower = edge === "start" ? "ArrowLeft" : "ArrowRight"
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={range.minimum}
      aria-valuemax={range.maximum}
      tabIndex={0}
      className={cn(
        "absolute inset-y-0 z-20 w-1 cursor-col-resize bg-transparent transition-colors before:absolute before:inset-y-0 before:-inset-x-1 hover:bg-spine/50 focus-visible:bg-spine/70",
        edge === "start" ? "-end-0.5" : "-start-0.5",
      )}
      title={t("Drag to resize. Double-click for the usual width.")}
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const delta = event.key === wider ? step
          : event.key === narrower ? -step
          : event.key === "Home" ? range.minimum - width
          : event.key === "End" ? range.maximum - width
          : null
        if (delta === null) return
        event.preventDefault()
        onResizeBy(delta)
      }}
    />
  )
}
