import type { EditorState } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

import { onceRead } from "@/editor/read-through"
import { rowLead, tableAt } from "@/editor/table-cells"

/**
 * Rows and columns put in, taken out and aligned, as Obsidian's table commands
 * do, wherever the table stands: in a list item its first line keeps the
 * item's mark, and in a quote every line its own.
 */

/** A table as its rows after what each line has before them. The second is the
    delimiter row. */
interface Parsed { from: number, to: number, leads: string[], rows: string[], row: number, column: number }

const insertedCell = "  "
const insertedRule = " --- "

/** A row's cells as written, spaces and all; an escaped pipe is text. */
function cellsOf(row: string): string[] {
  const inner = row.replace(/^\|/, "").trimEnd()
  const cells = inner.match(/(?:\\[\s\S]|[^|\\])*(?:\||$)/g)!.filter((cell, i) => cell || !i)
  return cells.map((cell) => cell.replace(/(^|[^\\])((?:\\\\)*)\|$/, "$1$2"))
}

const spliced = (list: string[], at: number, gone: number, ...added: string[]) => [...list.slice(0, at), ...added, ...list.slice(at + gone)]
const rowOf = (cells: string[]) => `|${cells.join("|")}|`

function parse(state: EditorState): Parsed | null {
  const { head } = state.selection.main
  const table = tableAt(state, head) ?? tableAt(state, head, 1)
  if (!table) return null
  const parsed: Parsed = { from: state.doc.line(table.first).from, to: state.doc.line(table.last).to, leads: [], rows: [], row: 0, column: 0 }
  for (let number = table.first; number <= table.last; number += 1) {
    const line = state.doc.line(number)
    const lead = rowLead(line, table)
    if (head >= line.from && head <= line.to) {
      parsed.row = parsed.rows.length
      const before = line.text.slice(lead, Math.max(lead, head - line.from))
      const last = cellsOf(line.text.slice(lead)).length - 1
      parsed.column = Math.min(last, before.replace(/^\|/, "").replace(/\\[\s\S]/g, "").split("|").length - 1)
    }
    parsed.leads.push(line.text.slice(0, lead))
    parsed.rows.push(line.text.slice(lead))
  }
  return parsed
}

/** The table written again, with the caret at the start of a cell. */
function write(view: EditorView, { from, to, leads }: Parsed, rows: string[], row: number, column: number): boolean {
  const { state } = view
  const lines = rows.length ? rows.map((text, i) => (leads[i] ?? leads[1]) + text) : [leads[0]]
  let caret = from
  if (rows.length) {
    for (let i = 0; i < row; i += 1) caret += lines[i].length + 1
    const cells = cellsOf(rows[row])
    const at = Math.min(column, cells.length - 1)
    caret += lines[row].length - rows[row].length + (rows[row].startsWith("|") ? 1 : 0)
    caret += cells.slice(0, at).reduce((sum, cell) => sum + cell.length + 1, 0) + (cells[at].startsWith(" ") ? 1 : 0)
  } else caret += leads[0].length
  view.dispatch({
    changes: { from, to, insert: lines.join(state.lineBreak) },
    selection: { anchor: caret },
    scrollIntoView: true,
    userEvent: "input",
  })
  return true
}

const editing = (edit: (view: EditorView, table: Parsed) => boolean) => onceRead((view) => {
  const table = view.state.readOnly ? null : parse(view.state)
  return table ? edit(view, table) : false
})

const insertRow = (below: boolean) => editing((view, table) => {
  const [header, rule, ...body] = table.rows
  const blank = rowOf(cellsOf(rule).map(() => insertedCell))
  // Above the header the new row is the header, and the old one a row.
  if (table.row < 2 && !below) return write(view, table, [blank, rule, header, ...body], 0, table.column)
  const at = Math.max(0, table.row - 2 + (below ? 1 : 0))
  return write(view, table, [header, rule, ...spliced(body, at, 0, blank)], at + 2, table.column)
})

const deleteRow = editing((view, table) => {
  const [header, rule, ...body] = table.rows
  if (table.row < 2) return write(view, table, body.length ? [body[0], rule, ...body.slice(1)] : [], 0, table.column)
  const left = spliced(body, table.row - 2, 1)
  return write(view, table, [header, rule, ...left], left.length ? Math.min(table.row, left.length + 1) : 0, table.column)
})

const insertColumn = (after: boolean) => editing((view, table) => {
  const at = table.column + (after ? 1 : 0)
  const rows = table.rows.map((row, i) => {
    const cells = cellsOf(row)
    return at > cells.length ? row : rowOf(spliced(cells, at, 0, i === 1 ? insertedRule : insertedCell))
  })
  return write(view, table, rows, table.row === 1 ? 0 : table.row, at)
})

const deleteColumn = editing((view, table) => {
  const { column } = table
  if (cellsOf(table.rows[1]).length === 1) return write(view, table, [], 0, 0)
  const rows = table.rows.map((row) => {
    const cells = cellsOf(row)
    return column < cells.length ? rowOf(cells.length > 1 ? spliced(cells, column, 1) : [insertedCell]) : row
  })
  return write(view, table, rows, table.row === 1 ? 0 : table.row, column)
})

/** The colons a delimiter cell has for a column aligned so. Asked for again,
    they go: Markdown's own default has none. */
const align = (left: boolean, right: boolean) => editing((view, table) => {
  const { state } = view
  const rule = state.doc.lineAt(table.from).number + 1
  const line = state.doc.line(rule)
  const cells = cellsOf(table.rows[1])
  const column = Math.min(table.column, cells.length - 1)
  const cell = cells[column]
  const core = cell.trim()
  const same = core.startsWith(":") === left && core.endsWith(":") === right
  const dashes = core.replace(/:/g, "")
  const wanted = same ? dashes : `${left ? ":" : ""}${dashes}${right ? ":" : ""}`
  const before = cells.slice(0, column).reduce((sum, each) => sum + each.length + 1, table.rows[1].startsWith("|") ? 1 : 0)
  const from = line.from + table.leads[1].length + before + cell.indexOf(core)
  view.dispatch({ changes: { from, to: from + core.length, insert: wanted }, userEvent: "input" })
  return true
})

export const insideTable = (state: EditorState) => parse(state) !== null

/** Listed in the command palette while the caret is in a table. */
export const tableCommands: readonly { command: string, label: string, run: (view: EditorView) => boolean }[] = [
  { command: "table-row-above", label: "Table: insert row above", run: insertRow(false) },
  { command: "table-row-below", label: "Table: insert row below", run: insertRow(true) },
  { command: "table-delete-row", label: "Table: delete row", run: deleteRow },
  { command: "table-column-before", label: "Table: insert column before", run: insertColumn(false) },
  { command: "table-column-after", label: "Table: insert column after", run: insertColumn(true) },
  { command: "table-delete-column", label: "Table: delete column", run: deleteColumn },
  { command: "table-align-left", label: "Table: align column left", run: align(true, false) },
  { command: "table-align-center", label: "Table: align column center", run: align(true, true) },
  { command: "table-align-right", label: "Table: align column right", run: align(false, true) },
]
