import { useState } from "react"

export type Picker = "quickOpen" | "goingToHeading" | "searching" | "commands" | "openRecent" | "sendingReference" | "pastVersions"

/** Which choose-by-typing dialog is up, if any. One at a time: opening one is a
    choice of what to look for, and two stacked would split the keyboard. */
export function usePickers() {
  const [showing, setShowing] = useState<Picker | null>(null)
  return {
    showing,
    /** As the modal guard reads them, one flag per dialog. */
    open: {
      quickOpen: showing === "quickOpen",
      goingToHeading: showing === "goingToHeading",
      searching: showing === "searching",
      commands: showing === "commands",
      openRecent: showing === "openRecent",
      sendingReference: showing === "sendingReference",
      pastVersions: showing === "pastVersions",
    },
    show: (picker: Picker) => setShowing(picker),
    change: (picker: Picker) => (open: boolean) => setShowing(open ? picker : null),
  }
}
