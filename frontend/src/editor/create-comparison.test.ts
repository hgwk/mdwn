// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { createComparison, type Comparison } from "@/editor/create-comparison"

let open: Comparison | null = null
let host: HTMLElement | null = null

function compare(left: string, right: string) {
  host = document.createElement("div")
  document.body.append(host)
  open = createComparison(
    host,
    { label: "left.md", content: left },
    { label: "right.md", content: right },
  )
  return host
}

afterEach(() => {
  open?.destroy()
  open = null
  host?.remove()
  host = null
})

const panes = (root: HTMLElement) => [...root.querySelectorAll(".cm-content")]

/** Two documents that each have an editor of their own are drawn here. A surface
    that could write would be a second owner of one of them, so both sides are
    read-only and there are no revert arrows - @codemirror/merge offers controls
    that copy a change across, and taking them would mean this view editing a
    document it does not own. */
describe("comparing two documents", () => {
  it("draws both, in order", () => {
    const root = compare("left one\n", "right one\n")

    const text = panes(root).map((pane) => pane.textContent)
    expect(text).toHaveLength(2)
    expect(text[0]).toContain("left one")
    expect(text[1]).toContain("right one")
  })

  it("lets neither side be edited", () => {
    const root = compare("left\n", "right\n")

    expect(panes(root).map((pane) => pane.getAttribute("contenteditable"))).toEqual(["false", "false"])
  })

  it("offers nothing that would copy a change into a document it does not own", () => {
    const root = compare("same\nleft only\n", "same\nright only\n")

    expect(root.querySelectorAll(".cm-merge-revert").length).toBe(0)
    expect(root.querySelectorAll("button").length).toBe(0)
  })

  /** MergeView lays itself out at the full height of the taller document and
      expects its container to be the scroller. Measured in the running app on two
      two-hundred paragraph documents: 10275px of comparison inside a 634px box
      that was overflow-hidden, so everything past the first screen was clipped
      away - no scrollbar, no key that reached it, nothing saying there was more.
      The scroller has to be bounded, and it has to be focusable for the same
      reason the formatted preview is: a reader without a pointer needs the arrow
      and page keys, and a div full of text does not get them. */
  it("gives the comparison a scroller a reader without a pointer can reach", () => {
    const root = compare("left\n", "right\n")
    const scroller = root.querySelector(".cm-mergeView")

    expect(scroller?.getAttribute("tabindex")).toBe("0")
    expect(scroller?.getAttribute("aria-label")).toBe("Comparison of left.md and right.md")
  })

  it("names each side, so two scrollers are not two anonymous ones", () => {
    const root = compare("left\n", "right\n")

    expect(panes(root).map((pane) => pane.getAttribute("aria-label"))).toEqual(["left.md", "right.md"])
  })

  // Prose, not code: the paragraph that did not change is what makes the one that
  // did readable, so nothing is folded away.
  it("keeps the unchanged text rather than collapsing it", () => {
    const shared = Array.from({ length: 40 }, (_, line) => `line ${line}`).join("\n")
    const root = compare(`${shared}\nleft tail\n`, `${shared}\nright tail\n`)

    expect(panes(root)[0]?.textContent).toContain("line 20")
    expect(root.querySelectorAll(".cm-collapsedLines").length).toBe(0)
  })
})
