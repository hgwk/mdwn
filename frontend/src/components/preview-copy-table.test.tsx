// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { MarkdownEditor } from "@/components/markdown-editor"
import { markdownForSelection } from "@/lib/preview-copy"

/** Copying from the preview hands back the Markdown behind the selection, and
    lib/preview-copy states the granularity: "Block granularity rather than
    character: selecting half a sentence gives the whole paragraph's Markdown,
    which is more than was asked for but never something the document does not
    say."
 *
 *  Tables broke that rule. The renderer put source offsets on every row and cell
 *  as well as on the table, so closest() found the cell. Measured in the running
 *  app on the table below: selecting one data cell copied "| 1 " - a fragment of
 *  a line, trailing space, no closing pipe - and selecting from the header to a
 *  data cell copied "| a | b |\n| - | - |\n| 1 ", ending mid-row. None of those
 *  paste back as a table.
 *
 *  The offsets belong to the table, which is the block. */
describe("copying part of a table from the preview", () => {
  afterEach(cleanup)

  const source = "# Heading\n\nBefore.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nAfter.\n"
  const table = "| a | b |\n| - | - |\n| 1 | 2 |"

  const previewWithTable = async () => {
    const view = render(
      <MarkdownEditor documentSession={1} content={source} mode="formatted" onChange={() => {}} />,
    )
    return await waitFor(() => {
      const pane = view.container.querySelector<HTMLElement>(".mdwn-preview-pane")
      const found = pane?.querySelector("table")
      if (!pane || !found) throw new Error("no table yet")
      return { pane, table: found }
    })
  }

  const copyOf = (pane: HTMLElement, start: Node, end: Node) => {
    const range = document.createRange()
    range.setStart(start, 0)
    range.setEnd(end, end.textContent?.length ?? 0)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    return markdownForSelection(source, selection, pane)
  }

  it("gives the whole table for one cell", async () => {
    const { pane, table: rendered } = await previewWithTable()
    const cell = rendered.querySelector("td")?.firstChild

    expect(copyOf(pane, cell!, cell!)).toBe(table)
  })

  it("gives the whole table from the header to a data cell", async () => {
    const { pane, table: rendered } = await previewWithTable()
    const heading = rendered.querySelector("th")?.firstChild
    const cell = rendered.querySelector("td")?.firstChild

    expect(copyOf(pane, heading!, cell!)).toBe(table)
  })

  /** Never a fragment of a line: that is the rule the cells broke. */
  it("never copies part of a line", async () => {
    const { pane, table: rendered } = await previewWithTable()
    const cell = rendered.querySelector("td")?.firstChild

    const copied = copyOf(pane, cell!, cell!) ?? ""

    for (const line of copied.split("\n")) {
      expect(source.split("\n")).toContain(line)
    }
  })

  /** The blocks either side still answer for themselves, so this did not simply
      widen everything to the whole document. */
  it("still gives one paragraph for a selection inside it", async () => {
    const { pane } = await previewWithTable()
    const paragraph = [...pane.querySelectorAll("p")].find((el) => el.textContent === "Before.")
    const text = paragraph?.firstChild

    expect(copyOf(pane, text!, text!)).toBe("Before.")
  })
})
