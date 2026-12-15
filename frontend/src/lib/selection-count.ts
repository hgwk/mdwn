import { useEffect, useState } from "react"

import { countText, type TextCount } from "@/lib/word-count"

const SELECTION_EVENT = "mdwn:selection"

/** What the editor has selected, read only when the count is wanted. */
type SelectedText = (() => string) | null

/** Tells the footer what is selected now, or that nothing is. */
export function announceSelection(text: SelectedText) {
  window.dispatchEvent(new CustomEvent<SelectedText>(SELECTION_EVENT, { detail: text }))
}

/**
 * The words and characters selected in the editor, as Obsidian's status bar
 * shows them, or null with nothing selected. Counted once the selection rests:
 * a selection being dragged across a large file changes every frame, and each
 * count of it is a pass over the text.
 */
export function useSelectionCount(): TextCount | null {
  const [count, setCount] = useState<TextCount | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const listen = (event: Event) => {
      clearTimeout(timer)
      const text = (event as CustomEvent<SelectedText>).detail
      if (!text) {
        setCount(null)
        return
      }
      timer = setTimeout(() => setCount(countText(text())), 120)
    }
    window.addEventListener(SELECTION_EVENT, listen)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(SELECTION_EVENT, listen)
    }
  }, [])
  return count
}
