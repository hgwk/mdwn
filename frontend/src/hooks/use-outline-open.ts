import { useCallback, useRef, useState } from "react"

const storageKey = "mdwn.outline-open"

/** How wide the outline is drawn. It is not resized: a long heading is cut off,
    and its whole text is its tooltip. */
export const outlineWidth = 208

/** The narrowest text the outline may stand beside. More than the floor the other
    panes keep (lib/fit-panes): they are worth a cramped document, and an aid to
    reading is not. */
const readableText = 440

/**
 * Whether the outline is on screen. The reader's choice is kept between
 * sessions, hidden until they first ask; it is drawn only where the text stays
 * wide enough to read, so it steps aside for a narrow window and for the
 * settings, and is back when there is room.
 */
export function useOutlineOpen(
  { room, sidebar, settings }: { room: number; sidebar: number; settings: number }, onNoRoom: () => void,
) {
  const [open, setOpen] = useState(() => localStorage.getItem(storageKey) === "shown")
  const fits = room - sidebar - settings - outlineWidth >= readableText
  const latest = useRef({ open, fits, onNoRoom })
  latest.current = { open, fits, onNoRoom }

  const toggle = useCallback(() => {
    const now = latest.current
    // Asked for where it cannot be seen, it is still being asked for.
    const next = !(now.open && now.fits)
    if (next && !now.fits) now.onNoRoom()
    if (next) localStorage.setItem(storageKey, "shown")
    else localStorage.removeItem(storageKey)
    setOpen(next)
  }, [])

  return { shown: open && fits, toggle }
}
