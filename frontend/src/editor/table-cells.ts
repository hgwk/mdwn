import { syntaxTree } from "@codemirror/language"
import { EditorSelection, type EditorState, type Line } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

/**
 * Tab and Shift-Tab inside a table go to the next and the previous cell, as in
 * Obsidian's table editing: past the last cell of a row onto the next row,
 * past the delimiter row, and past the last cell of the table onto a new row
 * with as many cells. Outside a table the keys do what they did.
 */

/** The table the position is in, as its first and last line numbers. */
function tableAt(state: EditorState, pos: number): { first: number, last: number } | null {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node.parent; node = node.parent) {
    if (node.name === "Table") return { first: state.doc.lineAt(node.from).number, last: state.doc.lineAt(node.to).number }
  }
  return null
}

const isDelimiterRow = (text: string) => /^[\s>]*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(text)

/** Where each cell's text starts on a row, after its pipe and a space. */
function cellStarts(line: Line): number[] {
  const starts: number[] = []
  const text = line.text
  // A table inside a quote or a list item starts after "> " or the indent.
  const lead = /^[\s>]*\|?/.exec(text)![0].length
  starts.push(lead)
  for (let i = lead; i < text.length; i += 1) {
    if (text[i] === "\\") { i += 1; continue }
    if (text[i] === "|" && i + 1 < text.length) starts.push(i + 1)
  }
  // Past the one space after the pipe, so an empty cell takes the text
  // between its spaces rather than against the next pipe.
  return starts.map((start) => line.from + start + (text[start] === " " ? 1 : 0))
}

function move(view: EditorView, forward: boolean): boolean {
  const { state } = view
  const range = state.selection.main
  if (state.readOnly || state.selection.ranges.length > 1) return false
  const table = tableAt(state, range.head)
  if (!table) return false
  const rows: Line[] = []
  for (let number = table.first; number <= table.last; number += 1) {
    const line = state.doc.line(number)
    if (!isDelimiterRow(line.text)) rows.push(line)
  }
  const cells = rows.flatMap(cellStarts)
  // The cell the caret is in starts at the last cell start at or before it.
  const current = cells.filter((start) => start <= range.from).length - 1
  const here = forward ? (current + 1 < cells.length ? current + 1 : -1) : current - 1
  if (here >= 0) {
    view.dispatch({ selection: EditorSelection.cursor(cells[here]), scrollIntoView: true })
    return true
  }
  if (!forward) return true
  // Past the last cell: a new row as wide as the header.
  const last = state.doc.line(table.last)
  const width = cellStarts(rows[0]).length
  // With the last row's own "> " or indent, so the row stays in the table.
  const prefix = /^[\s>]*/.exec(last.text)![0]
  const row = `${prefix}|${"  |".repeat(width)}`
  view.dispatch({
    changes: { from: last.to, insert: state.lineBreak + row },
    selection: EditorSelection.cursor(last.to + state.lineBreak.length + prefix.length + 2),
    scrollIntoView: true,
    userEvent: "input",
  })
  return true
}

export const nextTableCell = (view: EditorView) => move(view, true)
export const previousTableCell = (view: EditorView) => move(view, false)
