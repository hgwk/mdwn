import type { Range } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

/**
 * Korean puts spaces between its words, and a line of it breaks at them. Left
 * to itself the web view breaks anywhere between two syllables, as it must for
 * Japanese and Chinese, which have no spaces to break at: so this is said of
 * the lines that hold Hangul, and not of the document.
 */
const hangul = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/

const wholeWords = Decoration.line({ class: "cm-md-korean" })

/** The same for what is drawn in place of lines. */
export function keepKoreanWords(element: HTMLElement) {
  if (hangul.test(element.textContent ?? "")) element.classList.add("cm-md-korean")
}

function linesOf(view: EditorView): DecorationSet {
  const found: Range<Decoration>[] = []
  const { doc } = view.state
  let read = -1
  for (const { from, to } of view.visibleRanges) {
    for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
      // A fold splits a line's range in two.
      if (line.from > read && hangul.test(line.text)) found.push(wholeWords.range(line.from))
      read = Math.max(read, line.from)
      if (line.to >= to || line.number === doc.lines) break
    }
  }
  return Decoration.set(found)
}

export const koreanLines = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = linesOf(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) this.decorations = linesOf(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })
