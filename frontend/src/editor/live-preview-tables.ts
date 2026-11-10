import { syntaxTree } from "@codemirror/language"
import { type EditorState, type Extension, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view"

/**
 * A table drawn as a table, as Obsidian draws one, while the caret is not in it.
 * Rows of pipes are hard to read and harder to scan, and a table is the one
 * block whose Markdown looks least like what it means.
 *
 * Only drawn over, like the rest of the live preview: the widget stands in front
 * of the text, which stays as typed. Moving the caret into the table - with the
 * arrow keys, or by pressing the drawn table - shows its Markdown again for
 * editing. A table spans lines, so it is a block decoration, which CodeMirror
 * takes only from state: hence a field rather than the view plugin the rest of
 * the preview is drawn by.
 */

interface TableSpan { from: number; to: number; text: string }

class DrawnTable extends WidgetType {
  constructor(readonly text: string, readonly from: number) { super() }

  eq(other: DrawnTable) { return other.text === this.text && other.from === this.from }

  toDOM(view: EditorView) {
    const [head, delimiter, ...body] = this.text.split(/\r\n|\r|\n/).map(cellsOf)
    const align = (delimiter ?? []).map((cell) => {
      const left = cell.startsWith(":"), right = cell.endsWith(":")
      return left && right ? "center" : right ? "right" : left ? "left" : ""
    })
    const table = document.createElement("table")
    table.className = "cm-md-table"
    const row = (cells: string[], tag: "th" | "td") => {
      const tr = document.createElement("tr")
      cells.forEach((text, index) => {
        const cell = document.createElement(tag)
        cell.textContent = text
        if (align[index]) cell.style.textAlign = align[index]
        tr.append(cell)
      })
      return tr
    }
    const thead = document.createElement("thead")
    thead.append(row(head ?? [], "th"))
    const tbody = document.createElement("tbody")
    for (const cells of body) if (cells.length) tbody.append(row(cells, "td"))
    table.append(thead, tbody)
    const frame = document.createElement("div")
    frame.className = "cm-md-table-frame"
    frame.append(table)
    // Pressing the table is asking to edit it: the caret goes to its start,
    // which shows its Markdown.
    frame.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      view.dispatch({ selection: { anchor: this.from } })
      view.focus()
    })
    return frame
  }

  ignoreEvent() { return true }
}

/** A row's cells: split on pipes that are not escaped, without the outer ones. */
export function cellsOf(line: string): string[] {
  const trimmed = line.trim()
  if (!trimmed) return []
  const cells: string[] = []
  let cell = ""
  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index]
    if (char === "\\" && trimmed[index + 1] === "|") { cell += "|"; index += 1; continue }
    if (char === "|") { cells.push(cell); cell = ""; continue }
    cell += char
  }
  cells.push(cell)
  if (trimmed.startsWith("|")) cells.shift()
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) cells.pop()
  return cells.map((text) => text.trim())
}

function tablesIn(state: EditorState): TableSpan[] {
  const found: TableSpan[] = []
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name === "Document") return true
      if (node.name === "Table") found.push({ from: node.from, to: node.to, text: state.sliceDoc(node.from, node.to) })
      return false
    },
  })
  return found
}

function drawn(state: EditorState, tables: TableSpan[]): DecorationSet {
  const touched = (table: TableSpan) => state.selection.ranges.some((range) => range.from <= table.to && range.to >= table.from)
  return Decoration.set(tables.filter((table) => !touched(table)).map((table) =>
    Decoration.replace({ widget: new DrawnTable(table.text, table.from), block: true }).range(table.from, table.to)))
}

export function liveTables(): Extension {
  const tables = StateField.define<TableSpan[]>({
    create: tablesIn,
    update: (value, transaction) => transaction.docChanged || syntaxTree(transaction.state) !== syntaxTree(transaction.startState)
      ? tablesIn(transaction.state)
      : value,
  })
  const decorations = StateField.define<DecorationSet>({
    create: (state) => drawn(state, state.field(tables)),
    update: (value, transaction) => transaction.docChanged || transaction.selection
      || transaction.state.field(tables) !== transaction.startState.field(tables)
      ? drawn(transaction.state, transaction.state.field(tables))
      : value,
    provide: (field) => EditorView.decorations.from(field),
  })
  return [tables, decorations]
}
