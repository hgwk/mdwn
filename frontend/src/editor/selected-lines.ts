import { type EditorState, type SelectionRange } from "@codemirror/state"

/**
 * A selection without the line break it ends on.
 *
 * A triple-click, or Shift+Down from a line's start, selects a line together
 * with its break, so the selection ends at the start of the next line. Read
 * literally, a command then also acts on that next line - made it a task, or
 * put a closing mark at its start - when the reader chose one line.
 */
export function withoutTrailingBreak(state: EditorState, range: SelectionRange): { from: number; to: number } {
  const { from, to } = range
  if (to <= from) return { from, to }
  const end = state.doc.lineAt(to)
  if (to !== end.from || state.doc.lineAt(from).number === end.number) return { from, to }
  return { from, to: Math.max(from, state.doc.line(end.number - 1).to) }
}

export interface Span { from: number, to: number }

/** What a line opens with before its text: quote marks, a list's dash or
    number, a task's box, a heading's hashes. */
const lead = /^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)]|\[[ xX]\]|#{1,6})(?=[ \t])))*[ \t]*/

/** The selected text of each line, without what the line opens with and the
    spaces at its ends. Lines with no text - blank, a rule, a fence, a table's
    delimiter row - have none. */
export function textOfLines(state: EditorState, range: Span): Span[] {
  const spans: Span[] = []
  for (let pos = range.from; pos <= range.to;) {
    const line = state.doc.lineAt(pos)
    pos = line.to + 1
    const start = Math.max(range.from, line.from + lead.exec(line.text)![0].length)
    const text = state.sliceDoc(start, Math.max(start, Math.min(range.to, line.to)))
    if (/^[-*_=`~|:\s]*$/.test(text)) continue
    const from = start + text.length - text.trimStart().length
    spans.push({ from, to: from + text.trim().length })
  }
  return spans
}
