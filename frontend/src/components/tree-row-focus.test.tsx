// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { useTreeTabStop } from "@/components/tree-row-focus"

function Tree({ paths }: { paths: string[] }) {
  const tree = useTreeTabStop(paths[0])
  return (
    <nav ref={tree} role="tree">
      {paths.map((path) => (
        <button key={path} type="button" role="treeitem" data-tree-row data-tree-row-path={path} tabIndex={-1}>
          {path}
        </button>
      ))}
    </nav>
  )
}

const row = (name: string) => screen.getByRole("treeitem", { name })

afterEach(cleanup)

/** Measured in the running app: a row was focused, its document was moved to
    Trash, and the active element was <body>. The tab stop was repaired, so Tab
    reached the sidebar again - but from the top of the window, which is not
    where the reader was. Renaming in place had the same shape and is already
    answered here; deleting was not. */
describe("a tree row that goes while it has the focus", () => {
  it("hands the focus to the row that took its place", () => {
    const view = render(<Tree paths={["a", "b", "c"]} />)
    row("b").focus()

    view.rerender(<Tree paths={["a", "c"]} />)

    expect(document.activeElement).toBe(row("c"))
  })

  it("hands it to the last row when the last one went", () => {
    const view = render(<Tree paths={["a", "b", "c"]} />)
    row("c").focus()

    view.rerender(<Tree paths={["a", "b"]} />)

    expect(document.activeElement).toBe(row("b"))
  })

  /** Only when the row it was on is what went. A reader who clicked into the
      document and then deleted something from the menu stays in the document. */
  it("leaves the focus alone when it was never in the tree", () => {
    const outside = document.createElement("button")
    document.body.append(outside)
    const view = render(<Tree paths={["a", "b", "c"]} />)
    outside.focus()

    view.rerender(<Tree paths={["a", "c"]} />)

    expect(document.activeElement).toBe(outside)
    outside.remove()
  })

  it("leaves the focus alone when the row it was on is still there", () => {
    const view = render(<Tree paths={["a", "b", "c"]} />)
    row("a").focus()

    view.rerender(<Tree paths={["a", "b"]} />)

    expect(document.activeElement).toBe(row("a"))
  })

  // Nothing left to hand it to, and stealing it to an empty tree would be worse.
  it("does nothing when every row has gone", () => {
    const view = render(<Tree paths={["a"]} />)
    row("a").focus()

    view.rerender(<Tree paths={[]} />)

    expect(document.activeElement).toBe(document.body)
  })
})

/** The tab strip already answers this: closing the last document puts the focus
    on the empty document panel, a <p role="note" tabIndex={-1}>. The tree had
    nothing to hand it to and left <body> focused, which is right about the tree
    itself - standing on an empty tree says nothing - and wrong about the
    sidebar, which has an empty state of its own to stand on. So the tree takes a
    place to put the reader when it runs out of rows, and keeps leaving them on
    <body> when it is given none. */
function TreeWithEmptyState({ paths }: { paths: string[] }) {
  const note = useRef<HTMLParagraphElement>(null)
  const tree = useTreeTabStop(paths[0], () => note.current)
  return (
    <div>
      <nav ref={tree} role="tree">
        {paths.map((path) => (
          <button key={path} type="button" role="treeitem" data-tree-row data-tree-row-path={path} tabIndex={-1}>
            {path}
          </button>
        ))}
      </nav>
      {paths.length === 0 && <p ref={note} role="note" tabIndex={-1}>No documents here.</p>}
    </div>
  )
}

describe("a tree given somewhere to stand when it empties", () => {
  it("puts the reader on the empty state rather than on the body", () => {
    const view = render(<TreeWithEmptyState paths={["a"]} />)
    row("a").focus()

    view.rerender(<TreeWithEmptyState paths={[]} />)

    expect(document.activeElement).toBe(screen.getByRole("note"))
  })

  it("still leaves the reader wherever they went instead", () => {
    const view = render(<TreeWithEmptyState paths={["a"]} />)
    row("a").focus()
    const elsewhere = document.createElement("button")
    document.body.append(elsewhere)
    elsewhere.focus()

    view.rerender(<TreeWithEmptyState paths={[]} />)

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  it("prefers a surviving row to the empty state", () => {
    const view = render(<TreeWithEmptyState paths={["a", "b"]} />)
    row("a").focus()

    view.rerender(<TreeWithEmptyState paths={["b"]} />)

    expect(document.activeElement).toBe(row("b"))
  })
})
