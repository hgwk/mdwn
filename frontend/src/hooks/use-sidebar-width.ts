import { usePaneWidth } from "@/hooks/use-pane-width"
import { readZoom } from "@/lib/zoom"

// The separator announces this range and jumps to its ends, so the numbers the
// width is clamped to and the numbers a screen reader hears are one thing.
export const sidebarWidthRange = { minimum: 196, maximum: 420 } as const

/** A fifth of the window, but no more than names need: past that the room is the
    text's. */
const defaultSidebarWidth = () => Math.min(320, Math.max(240, Math.round(window.innerWidth / readZoom() / 5)))

export function useSidebarWidth() {
  return usePaneWidth({
    storageKey: "mdwn.sidebar-width",
    range: sidebarWidthRange,
    defaultWidth: defaultSidebarWidth,
    edge: "start",
  })
}
