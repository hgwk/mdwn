/**
 * The whole window larger or smaller, as Cmd+= and Cmd+- do in Obsidian: text,
 * sidebar and chrome together, so nothing is left at a size that no longer
 * matches the rest. A preference of the reader's, kept like the theme.
 */
const storageKey = "mdwn.zoom"
const steps = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6]

export function readZoom(): number {
  if (typeof localStorage === "undefined") return 1
  const stored = Number(localStorage.getItem(storageKey))
  return steps.includes(stored) ? stored : 1
}

export function applyZoom(zoom: number) {
  document.documentElement.style.setProperty("zoom", zoom === 1 ? "" : String(zoom))
}

function setZoom(zoom: number) {
  if (zoom === 1) localStorage.removeItem(storageKey)
  else localStorage.setItem(storageKey, String(zoom))
  applyZoom(zoom)
  // The panes fit themselves to the window's width in their own pixels, which
  // zoom has just changed without the window changing at all.
  window.dispatchEvent(new Event("resize"))
}

/** One step larger or smaller, stopping at the ends; or back to actual size. */
export function stepZoom(direction: 1 | -1 | 0) {
  if (direction === 0) return setZoom(1)
  const here = steps.indexOf(readZoom())
  setZoom(steps[Math.min(steps.length - 1, Math.max(0, here + direction))])
}
