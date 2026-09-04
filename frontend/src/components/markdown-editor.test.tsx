// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import * as createEditor from "@/editor/create-editor"
import { MarkdownEditor } from "@/components/markdown-editor"

/** This file carries MDWN's product boundary: the bytes on disk are the source
    of truth, so the formatted view must never be able to write. the renderer's
    serializer normalizes valid Markdown - list markers, hard breaks, reference
    links - so the guard is that the preview cannot emit a change at all, and is
    not editable. A round-trip assertion cannot guard this: the preview keeps its
    source as a plain field outside the document model, so comparing it to the
    input passes no matter what the serializer would have done. */
describe("the formatted editor", () => {
  afterEach(cleanup)

  it("shows external replacement without reporting an edit", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor documentSession={1} content="mine" onChange={onChange} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("mine"))

    view.rerender(<MarkdownEditor documentSession={1} content="the version on disk" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("the version on disk"))
    expect(view.container.textContent).not.toContain("mine")
    expect(onChange).not.toHaveBeenCalled()
    expect(view.container.querySelector("[contenteditable='false']")).not.toBeNull()
  })

  /** The table affordance was patched onto the DOM after the renderer had run,
      which only works if the render has actually happened by then. It is asked
      for synchronously, and React refuses that from inside an effect - "React
      cannot flush when React is already rendering", printed into the test output
      on this very path for who knows how long. So the pass read the previous
      document, and a table arriving in replaced content was left unreachable:
      no tab stop, no name, and it is the only way a reader without a pointer can
      scroll one sideways.

      Rendered as part of the table now rather than patched on afterwards, so
      there is no moment to be early for. */
  it("gives a table arriving in replaced content its keyboard affordance", async () => {
    const view = render(
      <MarkdownEditor documentSession={1} content="just words" onChange={() => {}} mode="formatted" />,
    )
    await waitFor(() => expect(view.container.textContent).toContain("just words"))

    view.rerender(
      <MarkdownEditor
        documentSession={1}
        content={"| a | b |\n| --- | --- |\n| 1 | 2 |\n"}
        onChange={() => {}}
        mode="formatted"
      />,
    )

    const table = await waitFor(() => {
      const found = view.container.querySelector("table")
      expect(found).not.toBeNull()
      return found!
    })
    expect(table.getAttribute("tabindex")).toBe("0")
    expect(table.getAttribute("aria-label")).toContain("arrow keys")
  })

  it("uses the latest content when props change while the preview initializes", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor documentSession={1} content="stale initial value" onChange={onChange} mode="formatted" />)

    view.rerender(<MarkdownEditor documentSession={1} content="latest value" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("latest value"))
    expect(view.container.textContent).not.toContain("stale initial value")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("says so when the preview cannot be opened, rather than showing nothing", async () => {
    const failing = vi.spyOn(createEditor, "createMarkdownPreview")
    failing.mockImplementation(() => { throw new Error("the preview could not start") })

    const view = render(<MarkdownEditor documentSession={1} content="# hidden" onChange={() => {}} mode="formatted" />)

    // A blank pane with no explanation reads as a document that lost its text.
    await waitFor(() => expect(view.container.textContent).toMatch(/could not be opened/i))
    failing.mockRestore()
  })
})

/** Measured in the running app, switching to the formatted view with a probe
    that survives a frozen main thread (a 10ms interval recording its longest
    gap; performance.now() around the click reads zero, because React does not
    flush this synchronously):

      1,500 rows   40 KB    9,010 nodes     518 ms
      3,000 rows   81 KB   18,010 nodes   1,658 ms
      6,000 rows  162 KB   36,010 nodes   6,813 ms
     12,000 rows  324 KB   72,010 nodes    9.5-17 s

    The byte ceiling above exists because a 2.8 MB fixture "held WebKit's main
    thread for several seconds". A 162 KB table is 6% of that fixture and blocks
    for longer, because bytes do not predict render cost - a table emits six
    nodes per row, while a 500 KB document of 100,000 plain lines rendered in
    170 ms. The window is entirely unresponsive for the duration, with no
    spinner and nothing to cancel. */
describe("a table too big for the formatted view", () => {
  afterEach(cleanup)

  const table = (rows: number) =>
    ["| a | b |", "| - | - |", ...Array.from({ length: rows }, () => "| c1 | c2 |")].join("\n")

  it("refuses a table past the row limit and says which limit it was", () => {
    const view = render(<MarkdownEditor documentSession={1} content={table(4000)} onChange={() => {}} mode="formatted" />)

    const said = view.container.querySelector("[role=status]")!.textContent!
    expect(said).toContain("rows")
    expect(said).toContain("Markdown source")
  })

  it("renders a table under the limit", async () => {
    const view = render(<MarkdownEditor documentSession={1} content={table(10)} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })

  it("counts rows only where a table can be, not inside a fenced code block", async () => {
    const fenced = ["```", ...Array.from({ length: 4000 }, () => "| not | a table |"), "```"].join("\n")
    const view = render(<MarkdownEditor documentSession={1} content={fenced} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })

  /** Asserted on what the limits say rather than on the pane being ready. Each
      guard answers synchronously, before the preview is built, so waiting for
      the status to be null was waiting for the renderer instead - and under
      full-suite load that wait timed out on this fixture, the heaviest here,
      failing a test about limits for a reason that had nothing to do with them.
      Alone it passed; the flake was in the waiting. */
  it("leaves a long document of ordinary lines alone", () => {
    const prose = Array.from({ length: 20000 }, (_, index) => `line ${index}`).join("\n")
    const view = render(<MarkdownEditor documentSession={1} content={prose} onChange={() => {}} mode="formatted" />)

    expect(view.container.querySelector("[role=status]")?.textContent ?? "").not.toContain("limit")
  })
})

/** The row limit exists because bytes do not predict what the formatted view
    costs to draw, and rows are not the only thing bytes fail to predict.
    Measured in the running app with a probe that survives a frozen main thread,
    on documents of blank-line separated paragraphs, every one of them under the
    512 KB ceiling: 20,000 blocks blocked for 517ms, 40,000 for 1.0s, 80,000
    (234 KB) for 2.3s and 170,000 (510 KB) for 7.8s - the same cost the row limit
    was written to keep out, through a different kind of block.

    That the count is the thing to ask about, rather than the size, was measured
    the other way too: 400,000 empty lines is 391 KB and draws 0 blocks in
    387ms. */
describe("a document of more blocks than the formatted view can draw", () => {
  afterEach(cleanup)

  // One character per block, so a count past the limit stays well under the byte
  // ceiling: 70,000 of these is 210 KB. Spelling the index out instead reaches
  // 560 KB and the size guard answers first, which would test the wrong branch.
  const blocks = (count: number) => Array.from({ length: count }, () => "x").join("\n\n")

  it("refuses past the block limit and says which limit it was", () => {
    const view = render(<MarkdownEditor documentSession={1} content={blocks(70_000)} onChange={() => {}} mode="formatted" />)

    const said = view.container.querySelector("[role=status]")!.textContent!
    expect(said).toContain("blocks")
    expect(said).toContain("Markdown source")
  })

  it("draws a document under the limit", async () => {
    const view = render(<MarkdownEditor documentSession={1} content={blocks(50)} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })

  /** Blank lines inside a fence separate nothing: the fence is one block however
      much it holds, and counting its lines would refuse a view the reader could
      have had - the same reason the row count skips fences. */
  it("counts blocks only where a block can begin, not inside a fenced code block", async () => {
    const fenced = ["```", blocks(70_000), "```"].join("\n")
    const view = render(<MarkdownEditor documentSession={1} content={fenced} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })

  /** Lines are not blocks. This is the 391 KB of empty lines from the note
      above, which the byte ceiling lets through and which costs almost nothing. */
  it("leaves a document of blank lines alone", async () => {
    const view = render(<MarkdownEditor documentSession={1} content={"\n".repeat(200_000)} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })
})

/** The row limit counts rows, and a table can be expensive without having many.
    Measured in the running app, every one of these under the 512 KB ceiling and
    under both the row and the block limit: 2,000 columns by 5 rows (10,000
    cells) blocked for 657ms, 200 columns by 121 rows (24,200 cells) for 2.9s,
    and 2,000 columns by 51 rows - 102,000 cells in a 215 KB document - for 62
    seconds. The window was not merely slow; the browser could not answer a
    health check while it drew.

    Cells, not columns: the widest table here is also the cheapest of the three.
    And not instead of rows either - 1,500 rows cost 518ms where 10,000 cells
    cost 657ms, so the two are separate axes and both limits stay. */
describe("a table too wide for the formatted view", () => {
  afterEach(cleanup)

  const table = (cols: number, rows: number) => [
    "|" + Array.from({ length: cols }, (_, i) => `c${i}`).join("|") + "|",
    "|" + Array.from({ length: cols }, () => "-").join("|") + "|",
    ...Array.from({ length: rows }, () => "|" + Array.from({ length: cols }, () => "x").join("|") + "|"),
  ].join("\n")

  it("refuses a table past the cell limit and says which limit it was", () => {
    const view = render(<MarkdownEditor documentSession={1} content={table(500, 60)} onChange={() => {}} mode="formatted" />)

    const said = view.container.querySelector("[role=status]")!.textContent!
    expect(said).toContain("cells")
    expect(said).toContain("Markdown source")
  })

  it("draws a table that is wide but small enough", async () => {
    const view = render(<MarkdownEditor documentSession={1} content={table(200, 20)} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })

  it("counts cells only where a table can be, not inside a fenced code block", async () => {
    const fenced = ["```", table(500, 60), "```"].join("\n")
    const view = render(<MarkdownEditor documentSession={1} content={fenced} onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.querySelector("[role=status]")).toBeNull())
  })

  /** A tall narrow table stays with the row limit, which is the cheaper question
      and the one that answers it: 3,000 rows of two columns is 6,000 cells. */
  it("still refuses a tall table by its rows rather than its cells", () => {
    const tall = table(2, 4000)
    const view = render(<MarkdownEditor documentSession={1} content={tall} onChange={() => {}} mode="formatted" />)

    expect(view.container.querySelector("[role=status]")!.textContent).toContain("rows")
  })
})

