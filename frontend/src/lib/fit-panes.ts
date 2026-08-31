import { settingsWidthRange } from "@/components/settings-panel"
import { sidebarWidthRange } from "@/hooks/use-sidebar-width"

/** The narrowest the document is allowed to become.
 *
 *  Both panes remember their width and neither knew anything about the window or
 *  about the other one, so flexbox settled it: measured in the running app at
 *  760x520, the smallest window MDWN allows, with both panes at widths a reader
 *  can drag them to, the panes came to 420 and 340 and the document being edited
 *  was 0 pixels wide - focused, typable, and not one character of it on screen.
 *
 *  320 because it always fits. The two pane minimums are 196 and 232, and
 *  196 + 232 + 320 is 748, inside the 760 that main.go enforces, so no window
 *  MDWN can be resized to has to choose between a usable pane and a visible
 *  document. */
export const documentFloor = 320

export interface PaneFit {
  sidebar: number
  settings: number
}

/** How wide the panes are actually drawn, given the room there is.
 *
 *  The remembered widths are left as they are: a reader who widened the sidebar
 *  on a large screen still has that width waiting when the window is large
 *  again. Only what is drawn is fitted. The settings panel gives up its room
 *  first - it is opened to change something and closed again, while the sidebar
 *  is how the reader moves around the workspace - and the sidebar only after
 *  that panel is already at its minimum.
 *
 *  Pass 0 for a pane that is not on screen. */
export function fitPanes({ room, sidebar, settings }: { room: number; sidebar: number; settings: number }): PaneFit {
  // One path: when the remembered widths already fit, the two clamps below
  // return them unchanged, so there is no separate case to keep in step.
  const spare = room - documentFloor
  const fittedSettings = settings > 0
    ? Math.max(settingsWidthRange.minimum, Math.min(settings, spare - sidebar))
    : 0
  const fittedSidebar = sidebar > 0
    ? Math.max(sidebarWidthRange.minimum, Math.min(sidebar, spare - fittedSettings))
    : 0
  return { sidebar: fittedSidebar, settings: fittedSettings }
}
