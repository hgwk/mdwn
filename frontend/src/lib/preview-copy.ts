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

/** The span of source a selection reaches, before it is measured against any
    particular document. Shared so that the two flavours the clipboard carries
    cannot come to describe different blocks. */
function spanForSelection(selection: Selection | null, root: Element): { start: number; end: number } | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return null

  const first = spanOf(range.startContainer, root, "first")
  const last = spanOf(range.endContainer, root, "last")
  if (!first && !last) return null

  return {
    start: Math.max(0, Math.min(first?.start ?? last!.start, last?.start ?? first!.start)),
    end: Math.max(first?.end ?? last!.end, last?.end ?? first!.end),
  }
}

export function markdownForSelection(source: string, selection: Selection | null, root: Element): string | null {
  const span = spanForSelection(selection, root)
  if (!span) return null
  const end = Math.min(source.length, span.end)
  if (end <= span.start) return null
  return source.slice(span.start, end)
}

/**
 * The same blocks as they are drawn, for the clipboard's other flavour.
 *
 * A clipboard carries several flavours at once and this pane was filling one.
 * preventDefault cancels the ones the browser would have supplied - the
 * text/html of the rendered selection among them - and only text/plain was put
 * back, so an application that prefers html and falls back to plain received the
 * Markdown source and pasted it literally. Measured in the running app:
 * defaultPrevented true, types ["text/plain"], no text/html at all.
 *
 * The plain flavour stays the document's own text, which is what this module is
 * for. This one is what the reader is looking at, cut to the same blocks so that
 * one copy cannot paste two different things depending on where it lands.
 *
 * Only the outermost blocks: the preview puts offsets on a list and on every
 * item inside it, and taking every element that has them would hand the items
 * over twice. Class names and the offset attributes ride along, which the
 * receiving applications ignore - they read the tags.
 */
export function htmlForSelection(selection: Selection | null, root: Element): string | null {
  const span = spanForSelection(selection, root)
  if (!span) return null
  const blocks = [...root.querySelectorAll(`[${SOURCE_START}]`)].filter((element) => {
    if (element.parentElement?.closest(`[${SOURCE_START}]`)) return false
    const offsets = offsetsOf(element)
    return offsets !== null && offsets.start >= span.start && offsets.end <= span.end
  })
  if (!blocks.length) return null
  return blocks.map((block) => block.outerHTML).join("\n")
}
