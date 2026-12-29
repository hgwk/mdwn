import type { ChangeDesc, Text } from "@codemirror/state"
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

/**
 * The line being read, held where it is on screen while another program writes
 * the document. CodeMirror holds one too, but lets go when the document turns
 * short for a moment - a fence left open takes in all that follows it - since
 * the browser then pulls the page down with it, and a page at its end is kept
 * at its end. A file being written grows and shrinks like that every second.
 *
 * Held from the first change outside until the reader does anything: scrolls,
 * presses, types, or goes somewhere.
 */

export interface HeldLine {
  /** Where it begins, or -1 while it is not in the text. */
  pos: number
  text: string
  /** How far below the top of the pane it stood, in pixels of the screen. */
  offset: number
}

/** The first of the lines that is still as it was. When none is - a file cut
    short, to be written again - the first that can be told from all others. */
export function lineToHold(lines: readonly HeldLine[], changes: ChangeDesc, doc: Text): { line: HeldLine | null, lines: HeldLine[] } {
  const now = lines.map((line) => {
    if (line.pos < 0 || changes.touchesRange(line.pos, line.pos + line.text.length) === "cover") return { ...line, pos: -1 }
    const at = doc.lineAt(changes.mapPos(line.pos, 1))
    return { ...line, pos: at.text === line.text ? at.from : -1 }
  })
  const kept = now.find((line) => line.pos >= 0)
  if (kept) return { line: kept, lines: now }
  const wanted = new Map(now.map((line) => [line.text, line]))
  const seen = new Set<string>()
  let pos = 0
  for (const text of doc.iterLines()) {
    const line = wanted.get(text)
    if (line) line.pos = seen.has(text) ? -1 : pos
    seen.add(text)
    pos += text.length + 1
  }
  return { line: now.find((line) => line.pos >= 0) ?? null, lines: now }
}

const readersOwn = ["wheel", "mousedown", "keydown", "touchstart"]

class HeldPlace {
  private lines: HeldLine[] = []
  private line: HeldLine | null = null

  // On the pane and not the text: its margins and its bar scroll it too.
  constructor(readonly view: EditorView) {
    for (const type of readersOwn) view.scrollDOM.addEventListener(type, this.release, { passive: true })
  }

  destroy() {
    for (const type of readersOwn) this.view.scrollDOM.removeEventListener(type, this.release)
  }

  /** Before the text from outside comes in. */
  hold() {
    const { view } = this
    // The top of a document stays its top, with what is new there in view.
    if (this.lines.length || view.scrollDOM.scrollTop <= 0) return
    const top = view.scrollDOM.getBoundingClientRect().top - view.documentTop
    for (const block of view.viewportLineBlocks) {
      const line = view.state.doc.lineAt(block.from)
      if (block.top < top || block.top > top + view.scrollDOM.clientHeight * view.scaleY || !line.text.trim()) continue
      this.lines.push({ pos: line.from, text: line.text, offset: block.top - top })
    }
  }

  release = () => {
    this.lines = []
    this.line = null
  }

  update(update: ViewUpdate) {
    if (!this.lines.length) return
    if (update.transactions.some((tr) => tr.isUserEvent("input") || tr.isUserEvent("delete") || (tr.selection && !tr.docChanged))) this.release()
    else if (update.docChanged) ({ line: this.line, lines: this.lines } = lineToHold(this.lines, update.changes, update.state.doc))
  }

  /** Once heights are known, and before the page is painted with them. */
  settle() {
    const { view, line } = this
    if (!line) return
    const top = view.scrollDOM.getBoundingClientRect().top - view.documentTop
    const moved = view.lineBlockAt(line.pos).top - top - line.offset
    if (Math.abs(moved) >= 1) view.scrollDOM.scrollTop += moved / view.scaleY
  }
}

const plugin = ViewPlugin.fromClass(HeldPlace)

export const heldPlace = [plugin, EditorView.updateListener.of((update) => {
  if (update.geometryChanged && !update.docChanged) update.view.plugin(plugin)?.settle()
})]

/** Holds what is on screen through the change about to be made. */
export const holdPlace = (view: EditorView) => view.plugin(plugin)?.hold()
