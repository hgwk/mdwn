import { usePaneWidth } from "@/hooks/use-pane-width"

// The separator announces this range and jumps to its ends, so the numbers the
// width is clamped to and the numbers a screen reader hears are one thing.
export const sidebarWidthRange = { minimum: 196, maximum: 420 } as const

export function useSidebarWidth() {
  return usePaneWidth({
    storageKey: "mdwn.sidebar-width",
    range: sidebarWidthRange,
    defaultWidth: 256,
    edge: "start",
  })
}
