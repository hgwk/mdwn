// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { EditorFailureBoundary } from "@/components/editor-failure-boundary"

function Throws(): never {
  throw new RangeError("Maximum call stack size exceeded")
}

afterEach(cleanup)

/** Measured in the running app: a 40 KB document of 20,000 nested emphasis
    markers overflowed the stack inside the source editor's markdown parser, and
    with nothing above it to catch the throw React unmounted the whole tree.
    #root was left with no children - a blank window, recoverable only by
    quitting and reopening. The preview already had a boundary; the pane beside
    it did not. */
describe("a document the editor cannot display", () => {
  it("keeps the failure inside the pane and says which document it was", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})

    render(
      <div>
        <span>the rest of the app</span>
        <EditorFailureBoundary label="nested-emphasis.md"><Throws /></EditorFailureBoundary>
      </div>,
    )

    expect(screen.getByText("the rest of the app")).toBeTruthy()
    expect(screen.getByRole("status").textContent).toContain("nested-emphasis.md")
    quiet.mockRestore()
  })

  it("shows the document when nothing is wrong", () => {
    render(<EditorFailureBoundary label="fine.md"><span>a document</span></EditorFailureBoundary>)

    expect(screen.getByText("a document")).toBeTruthy()
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("shortens a long label rather than spelling it out", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})

    render(
      <EditorFailureBoundary label={"deep/folder/".repeat(8) + "report.md"}><Throws /></EditorFailureBoundary>,
    )

    const said = screen.getByRole("status").textContent!
    expect(said).toContain("…")
    expect(said).toContain("report.md")
    quiet.mockRestore()
  })
  /** Shortening bounds the label at 48 glyphs, and that is not the same as
      fitting. Measured in the running app at the app's minimum window width
      with the sidebar at its widest, on a document named in wide glyphs that
      really does throw: the sentence ran 463px through a 360px pane with no
      scrollbar to reach it, and because it is centred it was cut at both ends -
      the reader lost "to carry on.", which is the only part telling them what
      to do about it. */
  it("lets an unbreakable name wrap, so the way out of the failure stays readable", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})

    render(<EditorFailureBoundary label={"W".repeat(41) + "x.md"}><Throws /></EditorFailureBoundary>)

    expect(screen.getByRole("status").className).toContain("[overflow-wrap:anywhere]")
    quiet.mockRestore()
  })
})

