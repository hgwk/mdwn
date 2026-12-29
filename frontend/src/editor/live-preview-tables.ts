import { syntaxTree } from "@codemirror/language"
import { type EditorState, type Extension, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view"
import { type SyntaxNode, Tree } from "@lezer/common"

import { keepKoreanWords } from "@/editor/korean-lines"
import { linkReferences, type LinkReferences, referencesOf } from "@/editor/link-references"
import { type QuoteLook, quoteLook } from "@/editor/live-preview-blocks"
import { katexReady, loaded } from "@/editor/math"
import { drawCellText } from "@/editor/table-cell-text"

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

interface TableSpan {
  /** From the start of the table's first line, its quote marks and indent with it. */
  from: number
  to: number
  /** The rows alone, a line each. */
  text: string
  /** What stands before the table on its first line. */
  lead: string
  quote: QuoteLook | null
}

class DrawnTable extends WidgetType {
  /** Whether what draws mathematics was there: a formula drawn before it loaded
      is its TeX, and is drawn again after. */
  readonly mathReady: boolean
  constructor(readonly table: TableSpan, readonly references: LinkReferences) {
    super()
    this.mathReady = !table.text.includes("$") || katexReady()
  }

  eq(other: DrawnTable) {
    const { text, lead, quote } = this.table
    return other.references === this.references && other.table.text === text && other.table.lead === lead
      && other.table.quote?.className === quote?.className && other.table.quote?.style === quote?.style
      && other.mathReady === this.mathReady
  }

  toDOM(view: EditorView) {
    const [head, delimiter, ...body] = this.table.text.split("\n").map(cellsOf)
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
        drawCellText(cell, text, this.references, view)
        if ((cell.textContent ?? "").length > 20) cell.className = "cm-md-table-long"
        keepKoreanWords(cell)
        if (align[index]) cell.style.textAlign = align[index]
        tr.append(cell)
      })
      return tr
    }
    const thead = document.createElement("thead")
    thead.append(row(head ?? [], "th"))
    const tbody = document.createElement("tbody")
    // Every row has as many cells as the header: GFM leaves out the ones past
    // it and fills in the ones missing.
    const columns = head?.length ?? 0
    for (const cells of body) if (cells.length) tbody.append(row(Array.from({ length: columns }, (_, index) => cells[index] ?? ""), "td"))
    table.append(thead, tbody)
    const frame = document.createElement("div")
    frame.className = "cm-md-table-frame"
    frame.append(table)
    // In a list, as far in as the item's own text; in a quote, with its bars.
    const { lead, quote } = this.table
    const inset = document.createElement("span")
    inset.className = "cm-md-table-inset"
    inset.textContent = lead.replace(/> ?/g, "")
    const block = document.createElement("div")
    block.className = "cm-md-table-block"
    if (quote) block.classList.add(...quote.className.split(" "))
    if (quote) block.style.cssText = quote.style
    block.append(inset, frame)
    // Pressing the table is asking to edit it: the caret goes to its start,
    // which shows its Markdown. Pressing a link or a footnote in it follows
    // that, which link-click.ts and footnotes.ts do.
    block.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || onItsOwn(event)) return
      event.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(block) + lead.length } })
      view.focus()
    })
    return block
  }

  ignoreEvent(event: Event) { return !onItsOwn(event) }
}

/** On something that answers a press itself. */
const onItsOwn = (event: Event) => event.target instanceof Element && event.target.closest(".cm-md-link, .cm-md-footnote") !== null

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

const containers = new Set(["Blockquote", "BulletList", "OrderedList", "ListItem"])

/** A table as its block holds it: from the block's start, and without what
    stands before it on its line, which is not the block's. */
type HeldTable = Pick<TableSpan, "from" | "to" | "text" | "quote">

function heldTable(state: EditorState, node: SyntaxNode, start: number): HeldTable {
  const rows: string[] = []
  // Row by row, so what a quote or a list puts before each is not in them.
  for (let row = node.firstChild; row; row = row.nextSibling) {
    if (row.name !== "QuoteMark") rows.push(state.sliceDoc(row.from, row.to))
  }
  let quote: SyntaxNode | null = node.parent
  while (quote && quote.name !== "Blockquote") quote = quote.parent
  return { from: node.from - start, to: node.to - start, text: rows.join("\n"), quote: quote && quoteLook(state, quote) }
}

/** What each block was found to hold. The parser gives a block no edit touched
    back as the same tree, so a key typed reads again only the block it is in:
    looking through all of them took longer than the rest of the key's work. */
const read = new WeakMap<Tree, HeldTable[]>()

function tablesOf(state: EditorState, block: Tree, start: number): HeldTable[] {
  const known = read.get(block)
  if (known) return known
  const found: HeldTable[] = []
  // A list or a quote is only looked through when it holds a pipe, which a
  // table cannot be written without.
  if (block.type.name === "Table" || state.sliceDoc(start, start + block.length).includes("|")) {
    syntaxTree(state).iterate({
      from: start,
      to: start + block.length,
      enter: (node) => {
        if (node.name === "Table" && node.from >= start) found.push(heldTable(state, node.node, start))
        return node.name === "Document" || containers.has(node.name)
      },
    })
  }
  read.set(block, found)
  return found
}

function tablesIn(state: EditorState): TableSpan[] {
  const found: TableSpan[] = []
  const lookIn = (tree: Tree, start: number) => tree.children.forEach((child, index) => {
    if (!(child instanceof Tree)) return
    const at = start + tree.positions[index]
    // The parser groups a long document's blocks under nodes with no name.
    if (child.type.isAnonymous) return lookIn(child, at)
    if (child.type.name !== "Table" && !containers.has(child.type.name)) return
    for (const table of tablesOf(state, child, at)) {
      const line = state.doc.lineAt(at + table.from)
      const lead = line.text.slice(0, at + table.from - line.from)
      // After a bullet or a number on the same line, which drawing over the
      // line would lose, it stays as written.
      if (/^[\s>]*$/.test(lead)) found.push({ ...table, from: line.from, to: at + table.to, lead })
    }
  })
  lookIn(syntaxTree(state), 0)
  return found
}

function drawn(state: EditorState, tables: TableSpan[]): DecorationSet {
  const touched = (table: TableSpan) => state.selection.ranges.some((range) => range.from <= table.to && range.to >= table.from)
  return Decoration.set(tables.filter((table) => !touched(table)).map((table) =>
    Decoration.replace({ widget: new DrawnTable(table, referencesOf(state)), block: true }).range(table.from, table.to)))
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
    update: (value, transaction) => transaction.docChanged || transaction.selection || transaction.effects.some((effect) => effect.is(loaded))
      || transaction.state.field(tables) !== transaction.startState.field(tables, false)
      ? drawn(transaction.state, transaction.state.field(tables))
      : value,
    provide: (field) => EditorView.decorations.from(field),
  })
  return [linkReferences, tables, decorations]
}
