import { inlineChildren, squash } from "@/lib/html-inline"

/** More columns than this are merged cells piled up, not a table. */
const mostColumns = 2000

const cellsOf = (row: HTMLTableRowElement) => [...row.cells]

/** The one cell of a table that is there to lay a page out, or that is all
    that was copied: it is read as what it holds. */
export function onlyCell(table: HTMLTableElement): HTMLElement | null {
  const cells = [...table.rows].flatMap(cellsOf)
  if (cells.length === 1) return cells[0]
  const filled = cells.filter((cell) => cell.textContent?.trim())
  return filled.length === 1 && filled[0].querySelector("table") ? filled[0] : null
}

/**
 * A table as a GFM table: the first row is the header, one cell per column. A
 * merged cell has its text once, in its first place, and leaves the others it
 * covers empty, so that what stands beside and below keeps its column. A column
 * no cell begins in is only the width of a merged one, and is left out.
 */
export function tableOf(table: HTMLTableElement): string {
  // Excel ends a range with a hidden row that holds the column widths.
  const source = [...table.rows].filter((row) => row.cells.length && row.style.display !== "none")
  if (!source.length) return ""
  const { rows, begun } = placed(source, true) ?? placed(source, false)!
  const columns = [...begun].sort((a, b) => a - b)
  const line = (texts: string[]) => `| ${columns.map((column) => texts[column] ?? "").join(" | ")} |`
  const ruled = `| ${columns.map((column) => rows[0].marks[column] ?? "---").join(" | ")} |`
  const caption = table.caption ? squash(inlineChildren(table.caption)) : ""
  const drawn = [line(rows[0].texts), ruled, ...rows.slice(1).map(({ texts }) => line(texts))].join("\n")
  return caption ? `${caption}\n\n${drawn}` : drawn
}
/** Each row's cells in the columns they stand in, and which columns a cell begins
    in; null when merged cells reach further than any table does. */
function placed(source: HTMLTableRowElement[], merged: boolean) {
  const begun = new Set<number>()
  /** For each column, how many rows below are still under a merged cell. */
  const covered: number[] = []
  const rows: { texts: string[], marks: string[] }[] = []
  for (const row of source) {
    const texts: string[] = []
    const marks: string[] = []
    let column = 0
    const pass = () => { while (covered[column]) covered[column++] -= 1 }
    for (const cell of cellsOf(row)) {
      pass()
      const [across, down] = merged ? [cell.colSpan, cell.rowSpan] : [1, 1]
      if (merged && column + across > mostColumns) return null
      begun.add(column)
      texts[column] = cellText(cell)
      for (let i = 0; i < across; i += 1) {
        marks[column + i] = markOf(cell)
        if (down > 1) covered[column + i] = down - 1
      }
      column += across
    }
    while (column < covered.length) { pass(); column += 1 }
    rows.push({ texts, marks })
  }
  return { rows, begun }
}

function cellText(cell: HTMLElement): string {
  return squash(inlineChildren(cell)).replace(/\|/g, "\\|")
}

const alignments: Record<string, string> = { left: ":---", center: ":---:", right: "---:" }

const markOf = (cell: HTMLElement) => alignments[cell.getAttribute("align") ?? cell.style.textAlign] ?? "---"
