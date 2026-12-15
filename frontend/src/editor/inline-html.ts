import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { insideCode } from "@/editor/in-code"

/**
 * The few HTML tags people write inside Markdown for what Markdown cannot say
 * - a highlight, an underline, a key, a superscript - drawn as what they mean,
 * as Obsidian draws them, and Obsidian's own "==highlight==" with them. Off the caret's line the tags step aside; on it they
 * show, like every other mark. Only these, and only as a pair on one line:
 * anything else stays the text it is.
 */

const marks: Record<string, Decoration> = {
  mark: Decoration.mark({ class: "cm-md-html-mark" }),
  u: Decoration.mark({ class: "cm-md-html-underline" }),
  ins: Decoration.mark({ class: "cm-md-html-underline" }),
  kbd: Decoration.mark({ class: "cm-md-html-kbd" }),
  sup: Decoration.mark({ class: "cm-md-html-sup" }),
  sub: Decoration.mark({ class: "cm-md-html-sub" }),
}

const pair = /<(mark|u|ins|kbd|sup|sub)>(.+?)<\/\1>/gi
/** Obsidian's highlight, "==words==", drawn like <mark>. Not "===" or "a == b". */
const highlight = /(?<![=\\])==([^\s=](?:.*?[^\s=\\])?)==(?!=)/g
const hidden = Decoration.replace({})

function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    for (let line = state.doc.lineAt(range.from).number; line <= state.doc.lineAt(range.to).number; line += 1) lines.add(line)
  }
  return lines
}

function inlineHtml(view: EditorView): DecorationSet {
  const { state } = view
  const revealed = revealedLines(state)
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      if (line.text.includes("==")) {
        for (const match of line.text.matchAll(highlight)) {
          const start = line.from + match.index
          const end = start + match[0].length
          if (insideCode(state, start) || insideCode(state, end - 1)) continue
          found.push(marks.mark.range(start + 2, end - 2))
          if (!revealed.has(line.number)) found.push(hidden.range(start, start + 2), hidden.range(end - 2, end))
        }
      }
      if (!line.text.includes("</")) continue
      for (const match of line.text.matchAll(pair)) {
        const start = line.from + match.index
        if (insideCode(state, start)) continue
        const openEnd = start + match[1].length + 2
        const closeStart = openEnd + match[2].length
        found.push(marks[match[1].toLowerCase()].range(openEnd, closeStart))
        if (!revealed.has(line.number)) {
          found.push(hidden.range(start, openEnd), hidden.range(closeStart, start + match[0].length))
        }
      }
    }
  }
  return Decoration.set(found, true)
}

export const liveInlineHtml = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = inlineHtml(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.selectionSet || update.viewportChanged) this.decorations = inlineHtml(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })
