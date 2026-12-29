import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"

import { type DocumentLocation, documentLocation } from "@/editor/document-location"
import { frontMatterEnd } from "@/editor/front-matter"
import { attributesOf, htmlLink, htmlPicture, linkAttributes } from "@/editor/html-tags"
import { insideCode } from "@/editor/in-code"
import { textRedraws } from "@/editor/redraw"

/**
 * The HTML people and agents write inside a sentence of Markdown - a key, a
 * superscript, a bold word, a link, a badge, a line break - drawn as what it
 * means, and Obsidian's own "==highlight==" with it. Off the caret's line the
 * tags step aside; on it they show, like every other mark. Only these, and a
 * pair only on one line: anything else stays the text it is. Nothing of it is
 * ever given to the page as markup.
 */

export const htmlMarks: Record<string, Decoration | undefined> = {
  mark: Decoration.mark({ class: "cm-md-html-mark" }),
  u: Decoration.mark({ class: "cm-md-html-underline" }),
  ins: Decoration.mark({ class: "cm-md-html-underline" }),
  kbd: Decoration.mark({ class: "cm-md-html-kbd" }),
  sup: Decoration.mark({ class: "cm-md-html-sup" }),
  sub: Decoration.mark({ class: "cm-md-html-sub" }),
  b: Decoration.mark({ class: "cm-md-strong" }),
  strong: Decoration.mark({ class: "cm-md-strong" }),
  i: Decoration.mark({ class: "cm-md-emphasis" }),
  em: Decoration.mark({ class: "cm-md-emphasis" }),
  code: Decoration.mark({ class: "cm-md-code" }),
  s: Decoration.mark({ class: "cm-md-strikethrough" }),
  del: Decoration.mark({ class: "cm-md-strikethrough" }),
}

const names = [...Object.keys(htmlMarks), "a"].join("|")
/** A pair of them, with the first one's attributes and what is between. */
export const htmlPair = new RegExp(`<(${names})(\\s[^<>]*)?>(.*?)</\\1>`, "gi")
// Not one escaped to be read as itself.
const tag = new RegExp(`(?<!(?<!\\\\)(?:\\\\\\\\)*\\\\)<(/?)(${names}|br|img)(\\s[^<>]*|/)?>`, "gi")
/** Obsidian's highlight, "==words==", drawn like <mark>. Not "===" or "a == b". */
export const highlight = /(?<![=\\])==([^\s=](?:.*?[^\s=\\])?)==(?!=)/g
const hidden = Decoration.replace({})

class Break extends WidgetType {
  eq() { return true }
  toDOM() {
    const frame = document.createElement("span")
    frame.className = "cm-md-html-break"
    frame.append(document.createElement("br"))
    return frame
  }
  ignoreEvent() { return false }
}
const lineBreak = Decoration.replace({ widget: new Break() })

class HtmlPicture extends WidgetType {
  constructor(readonly written: string, readonly location: DocumentLocation | null) { super() }
  eq(other: HtmlPicture) { return other.written === this.written && other.location === this.location }
  toDOM() { return htmlPicture(attributesOf(this.written), this.location) }
  ignoreEvent() { return false }
}

function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    for (let line = state.doc.lineAt(range.from).number; line <= state.doc.lineAt(range.to).number; line += 1) lines.add(line)
  }
  return lines
}

function highlightsIn(state: EditorState, line: { from: number, text: string }, shown: boolean, found: Range<Decoration>[]) {
  for (const match of line.text.matchAll(highlight)) {
    const start = line.from + match.index
    const end = start + match[0].length
    if (insideCode(state, start) || insideCode(state, end - 1)) continue
    found.push(htmlMarks.mark!.range(start + 2, end - 2))
    if (!shown) found.push(hidden.range(start, start + 2), hidden.range(end - 2, end))
  }
}

function tagsIn(state: EditorState, line: { from: number, to: number, text: string }, shown: boolean, found: Range<Decoration>[]) {
  const open: { name: string, written: string, from: number, to: number }[] = []
  for (const match of line.text.matchAll(tag)) {
    const from = line.from + match.index
    const to = from + match[0].length
    const name = match[2].toLowerCase()
    if (insideCode(state, from)) continue
    if (name === "img") {
      if (!match[1] && !shown) found.push(Decoration.replace({ widget: new HtmlPicture(match[0], state.facet(documentLocation)) }).range(from, to))
    } else if (name === "br") {
      // At the end of a line, that is the break already.
      if (!shown) found.push((state.sliceDoc(to, line.to).trim() ? lineBreak : hidden).range(from, to))
    } else if (!match[1]) {
      open.push({ name, written: match[0], from, to })
    } else {
      const at = open.map((opened) => opened.name).lastIndexOf(name)
      if (at < 0) continue
      // What was opened inside and never closed is text.
      const [opened] = open.splice(at)
      const link = name === "a" ? htmlLink(attributesOf(opened.written)) : null
      const mark = link ? Decoration.mark({ class: "cm-md-link", attributes: linkAttributes(link) }) : htmlMarks[name]
      // Over the tags too when they are hidden: a picture filling it is then in it.
      if (mark && from > opened.to) found.push(shown ? mark.range(opened.to, from) : mark.range(opened.from, to))
      if (!shown) found.push(hidden.range(opened.from, opened.to), hidden.range(from, to))
    }
  }
}

function inlineHtml(view: EditorView): DecorationSet {
  const { state } = view
  const revealed = revealedLines(state)
  const matterEnd = frontMatterEnd(state)
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges) {
    for (let pos = Math.max(from, matterEnd + 1); pos <= to;) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      const shown = revealed.has(line.number)
      if (line.text.includes("==")) highlightsIn(state, line, shown, found)
      if (line.text.includes("<")) tagsIn(state, line, shown, found)
    }
  }
  return Decoration.set(found, true)
}

export const liveInlineHtml = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = inlineHtml(view) }
  update(update: ViewUpdate) {
    if (update.selectionSet || textRedraws(update)) this.decorations = inlineHtml(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })
