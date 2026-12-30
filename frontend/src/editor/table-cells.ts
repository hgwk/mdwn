import { insertNewlineAndIndent } from "@codemirror/commands"
import { syntaxTree } from "@codemirror/language"
import { EditorSelection, Prec, type EditorState, type Line } from "@codemirror/state"
import { keymap, type EditorView } from "@codemirror/view"

import { onceRead } from "@/editor/read-through"

/**
 * Tab and Shift-Tab inside a table go to the next and the previous cell, as in
 * Obsidian's table editing: past the last cell of a row onto the next row,
 * past the delimiter row, and past the last cell of the table onto a new row
 * with as many cells. Enter goes to the cell below, onto a new row past the
 * last one, and out of the table from an empty last row; a line break inside a
 * row cut it in two. Outside a table the keys do what they did.
 */

/** A table: where it begins, and its first and last line numbers. */
export interface Table { from: number, first: number, last: number }

export function tableAt(state: EditorState, pos: number, side: -1 | 1 = -1): Table | null {
  for (let node = syntaxTree(state).resolveInner(pos, side); node.parent; node = node.parent) {
    if (node.name === "Table") return { from: node.from, first: state.doc.lineAt(node.from).number, last: state.doc.lineAt(node.to).number }
  }
  return null
}

/** What a row has before it: the quote's "> " or the indent, and on the first
    line of a table that opens a list item, the item's own mark. */
export function rowLead(line: Line, table: Table): number {
  return line.number === table.first ? table.from - line.from : /^[\s>]*/.exec(line.text)![0].length
}

/** Where each cell's text starts on a row, after its pipe and a space. */
function cellStarts(line: Line, table: Table): number[] {
  const starts: number[] = []
  const text = line.text
  const row = rowLead(line, table)
  const lead = row + (text[row] === "|" ? 1 : 0)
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
    // The second line is the delimiter row; one of dashes below it is a row.
    if (number !== table.first + 1) rows.push(state.doc.line(number))
  }
  const cells = rows.flatMap((row) => cellStarts(row, table))
  // The cell the caret is in starts at the last cell start at or before it.
  const current = cells.filter((start) => start <= range.from).length - 1
  const here = forward ? (current + 1 < cells.length ? current + 1 : -1) : current - 1
  if (here >= 0) {
    view.dispatch({ selection: EditorSelection.cursor(cells[here]), scrollIntoView: true, userEvent: "select" })
    return true
  }
  if (!forward) return true
  // Past the last cell.
  addRow(view, table, 0)
  return true
}

/** A new row at the end of the table, as wide as its header, with the caret in
    the given column. */
function addRow(view: EditorView, table: Table, column: number) {
  const { state } = view
  const last = state.doc.line(table.last)
  const width = cellStarts(state.doc.line(table.first), table).length
  // With the last row's own "> " or indent, so the row stays in the table.
  const prefix = /^[\s>]*/.exec(last.text)![0]
  view.dispatch({
    changes: { from: last.to, insert: `${state.lineBreak}${prefix}|${"  |".repeat(width)}` },
    // A line break is one position, whatever the file writes it as.
    selection: EditorSelection.cursor(last.to + 1 + prefix.length + 2 + 3 * Math.min(column, width - 1)),
    scrollIntoView: true,
    userEvent: "input",
  })
}

function cellBelow(view: EditorView): boolean {
  const { state } = view
  const { head, empty } = state.selection.main
  if (state.readOnly || !empty || state.selection.ranges.length > 1) return false
  const table = tableAt(state, head)
  if (!table) return false
  const line = state.doc.lineAt(head)
  // Before the first cell and after the last, Enter is how a table is written
  // by hand and how a line is opened above it.
  if (!line.text.slice(head - line.from).trim() || head - line.from <= rowLead(line, table)) return false
  if (line.number === table.last && line.number > table.first + 1 && /^[\s>|]*$/.test(line.text)) {
    // A blank line ends a table; without one, what is typed next is a row.
    const prefix = /^[\s>]*/.exec(line.text)![0]
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: prefix.trimEnd() + state.lineBreak + prefix },
      selection: EditorSelection.cursor(line.from + prefix.trimEnd().length + 1 + prefix.length),
      scrollIntoView: true,
      userEvent: "input",
    })
    return true
  }
  const column = Math.max(0, cellStarts(line, table).filter((start) => start <= head).length - 1)
  const below = Math.max(line.number + 1, table.first + 2)
  if (below > table.last) {
    addRow(view, table, column)
    return true
  }
  const cells = cellStarts(state.doc.line(below), table)
  view.dispatch({ selection: EditorSelection.cursor(cells[Math.min(column, cells.length - 1)]), scrollIntoView: true, userEvent: "select" })
  return true
}

/** In front of the list's Enter, so what that goes by has been read as well.
    Unread, Enter is the line break it is anywhere. */
export const tableEnter = Prec.high(keymap.of([{ key: "Enter", run: onceRead(cellBelow, insertNewlineAndIndent) }]))
export const nextTableCell = onceRead((view) => move(view, true))
export const previousTableCell = onceRead((view) => move(view, false))
