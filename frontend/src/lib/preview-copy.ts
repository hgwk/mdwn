/**
 * The Markdown behind what is selected in the formatted preview.
 *
 * Copying from the preview handed over the rendering: styled HTML for anything
 * that takes it, and for plain text the words with the syntax stripped out -
 * "Heading", "Body with bold and code", a table as tab-separated cells. Neither
 * is the document. In an editor whose whole claim is that the text on disk is the
 * only copy, copying has to give back that text.
 *
 * Each block the renderer draws carries the offsets it came from, so a selection
 * is answered by the span of source between the first block it touches and the
 * last. Block granularity rather than character: selecting half a sentence gives
 * the whole paragraph's Markdown, which is more than was asked for but never
 * something the document does not say.
 */
/** The href a document wrote, kept on the anchor beside the rendered one. Named
    here with the other attributes the renderer and its readers have to agree on;
    the reason it exists is written where it is set. */
export const DOCUMENT_HREF = "data-md-href"

export const SOURCE_START = "data-md-start"
export const SOURCE_END = "data-md-end"

function offsetsOf(held: Element | null): { start: number; end: number } | null {
  if (!held) return null
  const start = Number(held.getAttribute(SOURCE_START))
  const end = Number(held.getAttribute(SOURCE_END))
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null
}

/** Select-all puts the boundary on the container rather than on a block inside
    it, and walking up from there finds nothing - so a whole-document copy came
    back empty and fell through to the rendering. Looked for inside as well, and
    which end of it matters. */
function spanOf(node: Node | null, root: Element, edge: "first" | "last"): { start: number; end: number } | null {
  const element = node instanceof Element ? node : node?.parentElement ?? null
  if (!element || !root.contains(element)) return null
  const above = offsetsOf(element.closest(`[${SOURCE_START}]`))
  if (above) return above
  const within = element.querySelectorAll(`[${SOURCE_START}]`)
  return offsetsOf(edge === "first" ? within[0] ?? null : within[within.length - 1] ?? null)
}

export function markdownForSelection(source: string, selection: Selection | null, root: Element): string | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return null

  const first = spanOf(range.startContainer, root, "first")
  const last = spanOf(range.endContainer, root, "last")
  if (!first && !last) return null

  const start = Math.max(0, Math.min(first?.start ?? last!.start, last?.start ?? first!.start))
  const end = Math.min(source.length, Math.max(first?.end ?? last!.end, last?.end ?? first!.end))
  if (end <= start) return null
  return source.slice(start, end)
}
