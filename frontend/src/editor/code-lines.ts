import { type EditorState, type Range } from "@codemirror/state"
import { Decoration } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"

import { ownHeight } from "@/editor/own-height"
import { isTouched } from "@/editor/placed-caret"

/**
 * The lines of a block of code. One too long for the pane goes on under its own
 * indent, as VS Code wraps it. And where characters are set out in columns, as
 * in a drawing made of "┌─┐", those a terminal gives two columns get two: the
 * faces Hangul and emoji come in are no part of the code's own, and left every
 * box with words in it out of line.
 */

const wideChar = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}/gu
const boxes = /[\u2500-\u257f]/
/** Something set apart by more than a space from what is before it. */
const columns = /\S {2,}\S/
/** Longer than anyone lays out by hand. */
const longest = 20_000

const plain = Decoration.line({ class: "cm-md-codeblock" })
const hidden = Decoration.replace({})
const wide = Decoration.mark({ class: "cm-md-wide" })

/** How many columns a line takes, a tab going to the next stop. */
function columnsOf(text: string, tabSize: number): number {
  let count = text.length
  for (const { 0: char } of text.matchAll(wideChar)) count += 2 - char.length
  for (let tab = text.indexOf("\t"), shift = 0; tab >= 0; tab = text.indexOf("\t", tab + 1)) {
    const more = tabSize - 1 - (tab + shift) % tabSize
    shift += more
    count += more
  }
  return count
}

function codeLine(text: string, tabSize: number) {
  const lead = /^(?: +|\t+)(?=\S)/.exec(text)?.[0]
  // A tab further along stands where the line begins, and would move with it.
  if (!lead || text.includes("\t", lead.length)) return plain
  const indent = lead[0] === "\t" ? lead.length * tabSize : lead.length
  return Decoration.line({ class: "cm-md-codeblock", attributes: { style: `--code-indent: ${indent}` } })
}

/** Languages that say only that the code is in none. */
const noLanguage = /^(?:te?xt|plain(?:text)?)$/i

/** The lines a block of code is fenced with stand empty while it is read, as
    its room above and below, and the first names the language at its end. */
function hideFences(state: EditorState, block: SyntaxNode, found: Range<Decoration>[]) {
  const [open, close] = block.getChildren("CodeMark")
  if (!open) return
  const line = state.doc.lineAt(open.from)
  found.push(hidden.range(open.from, line.to))
  if (close) found.push(hidden.range(close.from, close.to))
  const info = block.getChild("CodeInfo")
  const language = info ? state.sliceDoc(info.from, info.to).split(/[\s{]/)[0] : ""
  if (language && !noLanguage.test(language)) {
    found.push(Decoration.line({ class: "cm-md-code-language", attributes: { "data-language": language } }).range(line.from))
  }
}

export function codeLines(
  state: EditorState, block: SyntaxNode, visible: readonly { from: number, to: number }[], found: Range<Decoration>[],
) {
  if (!isTouched(state, state.doc.lineAt(block.from).from, state.doc.lineAt(block.to).to)) hideFences(state, block, found)
  const code = block.to - block.from > longest ? "" : state.sliceDoc(block.from, block.to)
  const drawing = boxes.test(code)
  const aligned = drawing || columns.test(code)
  // A drawing is not wrapped but scrolled: see drawing-scroll.
  const attributes: Record<string, string> = drawing ? { style: `--columns: ${Math.max(...code.split("\n").map((text) => columnsOf(text, state.tabSize)))}` } : {}
  const drawn = Decoration.line({ class: "cm-md-codeblock cm-md-drawing", attributes })
  const end = Decoration.line({ class: "cm-md-codeblock cm-md-drawing cm-md-drawing-end", attributes })
  for (let pos = block.from; pos <= block.to;) {
    const line = state.doc.lineAt(pos)
    pos = line.to + 1
    if (!visible.some(({ from, to }) => line.from <= to && line.to >= from)) continue
    found.push((!drawing ? codeLine(line.text, state.tabSize) : pos > block.to ? end : drawn).range(line.from))
    if (line.length) found.push(ownHeight.range(line.from, line.to))
    if (!aligned) continue
    for (const { 0: char, index } of line.text.matchAll(wideChar)) found.push(wide.range(line.from + index, line.from + index + char.length))
  }
}
