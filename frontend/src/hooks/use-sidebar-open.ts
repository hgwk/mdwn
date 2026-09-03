import { useCallback, useState } from "react"

const storageKey = "mdwn.sidebar-open"

/**
 * Whether the reader wants the sidebar, kept between sessions.
 *
 * Every other view choice beside it is remembered - the sidebar's own width,
 * the settings width, the theme, the contrast, which view documents open in -
 * and this one was a plain useState(true), so hiding the sidebar to write and
 * reopening MDWN brought it back. Remembering the width a reader set while
 * forgetting that they wanted it gone is half an answer.
 *
 * Anything but the stored "hidden" means shown, so a corrupt or missing value
 * leaves the reader looking at their documents rather than at an empty window.
 */
export function useSidebarOpen() {
  const [open, setOpen] = useState(() => localStorage.getItem(storageKey) !== "hidden")

  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current
      localStorage.setItem(storageKey, next ? "shown" : "hidden")
      return next
    })
  }, [])

  return { open, toggle }
}
