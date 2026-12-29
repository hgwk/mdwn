import { useState } from "react"

import { useSettingsPaneWidth } from "@/hooks/use-settings-width"
import { useOutlineOpen } from "@/hooks/use-outline-open"
import { useSidebarOpen } from "@/hooks/use-sidebar-open"
import { useSidebarWidth } from "@/hooks/use-sidebar-width"
import { useWindowWidth } from "@/hooks/use-window-width"
import { fitPanes, fittedPaneMaximums } from "@/lib/fit-panes"

/** The sidebar and the settings panel: which are open, and how wide each is
    drawn beside the document. The outline takes what room they leave. */
export function usePanes(onNoRoomForOutline: () => void) {
  const sidebar = useSidebarWidth()
  const { open: sidebarOpen, toggle: toggleSidebar } = useSidebarOpen()
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Asking for settings a second time is asking to be back in the panel.
  const [settingsFocusNonce, setSettingsFocusNonce] = useState(0)
  const settingsPane = useSettingsPaneWidth()
  const room = useWindowWidth()
  // Both panes remember a width and neither knows about the other or about
  // the window, which left the document 0 pixels wide at 760x520 with both
  // widened. Drawn to fit; what the reader set is still remembered.
  const panes = { room, sidebar: sidebarOpen ? sidebar.width : 0, settings: settingsOpen ? settingsPane.width : 0 }
  const drawn = fitPanes(panes)
  const outline = useOutlineOpen({ room, ...drawn }, onNoRoomForOutline)
  return {
    outline,
    sidebar, sidebarOpen, toggleSidebar, settingsPane, settingsOpen, settingsFocusNonce,
    openSettings: () => {
      setSettingsOpen(true)
      setSettingsFocusNonce((count) => count + 1)
    },
    closeSettings: () => setSettingsOpen(false),
    drawn,
    // What each separator announces as its maximum, so End goes where it says.
    reach: fittedPaneMaximums(panes),
  }
}
