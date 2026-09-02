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
})
