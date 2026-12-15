import { useEffect } from "react"

const COLLAPSE_EVENT = "mdwn:collapse-folders"

/** Closes every open folder in the sidebar, as Obsidian's "Collapse all" does.
    Each folder holds whether it is open, so each is told rather than set. */
export function collapseAllFolders() {
  window.dispatchEvent(new Event(COLLAPSE_EVENT))
}

/** Runs `close` when the reader asks for every folder to be collapsed. */
export function useCollapseAll(close: () => void) {
  useEffect(() => {
    window.addEventListener(COLLAPSE_EVENT, close)
    return () => window.removeEventListener(COLLAPSE_EVENT, close)
  }, [close])
}
