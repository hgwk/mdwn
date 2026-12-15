import { useEffect, useState } from "react"

/**
 * How wide the text runs: "readable" holds it to a column a reader's eye can
 * follow from one line to the next, as Obsidian's "readable line length" does;
 * "full" lets it fill the pane, for tables and long code. A preference of the
 * reader's, kept in this browser storage like the theme, never in a document.
 */
export type LineWidth = "readable" | "full"

const storageKey = "mdwn.line-width"

export function readLineWidth(): LineWidth {
  return localStorage.getItem(storageKey) === "full" ? "full" : "readable"
}

export function applyLineWidth(width: LineWidth) {
  document.documentElement.classList.toggle("wide-lines", width === "full")
}

export function useLineWidth() {
  const [width, setWidth] = useState<LineWidth>(readLineWidth)
  useEffect(() => {
    applyLineWidth(width)
    if (width === "readable") localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, width)
  }, [width])
  return [width, setWidth] as const
}
