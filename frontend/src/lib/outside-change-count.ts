import { useSyncExternalStore } from "react"

/** How many places in the document on screen are marked as changed outside:
    told by its editor, for the footer and the menus, which live apart from it. */
let current: { editor: object; count: number } | null = null
const listeners = new Set<() => void>()

export const outsideChangeCount = () => current?.count ?? 0

/** Told by an editor as its marks change, and with nothing as it goes. Only the
    editor told last answers: a new one may come before the old one has gone. */
export function tellOutsideChangeCount(editor: object, count: number | null) {
  if (count === null && current?.editor !== editor) return
  current = count === null ? null : { editor, count }
  for (const listener of listeners) listener()
}

function listen(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useOutsideChangeCount = () => useSyncExternalStore(listen, outsideChangeCount)
