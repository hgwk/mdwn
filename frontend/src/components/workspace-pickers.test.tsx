// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const reveal = vi.fn()
const hold = vi.fn()
vi.mock("@/lib/reveal-line", () => ({ requestRevealLine: (line: number) => reveal(line), holdRevealFor: (path: string, line: number) => hold(path, line) }))
let chosen: ((path: string, line: number) => void) | null = null
vi.mock("@/components/search-dialog", () => ({
  SearchDialog: (props: { onChoose: (path: string, line: number) => void }) => { chosen = props.onChoose; return null },
}))

const { WorkspacePickers } = await import("@/components/workspace-pickers")

const pickers = { showing: null, open: { quickOpen: false, goingToHeading: false, searching: false, commands: false, openRecent: false, sendingReference: false, pastVersions: false }, show: () => {}, change: () => () => {} }

function show(activePath: string, onOpenDocument = vi.fn(async () => {})) {
  const view = render(<WorkspacePickers pickers={pickers} entries={[]} activePath={activePath} onOpenDocument={onOpenDocument} content="" onRunCommand={vi.fn()} commandListed={() => true} panes={[]} onChoosePane={vi.fn()} />)
  return { view, onOpenDocument }
}

describe("opening a search result at its line", () => {
  afterEach(() => {
    cleanup()
    reveal.mockReset()
  })

  it("moves to the line at once in the document already open", () => {
    show("/w/a.md")
    act(() => chosen!("/w/a.md", 7))
    expect(reveal).toHaveBeenCalledWith(7)
  })

  /** The editor for another document does not exist yet when it is chosen. */
  it("holds the line for the editor of another document", () => {
    const { onOpenDocument } = show("/w/a.md")
    act(() => chosen!("/w/b.md", 3))

    expect(onOpenDocument).toHaveBeenCalledWith("/w/b.md")
    expect(hold).toHaveBeenCalledWith("/w/b.md", 3)
    expect(reveal).not.toHaveBeenCalled()
  })
})
