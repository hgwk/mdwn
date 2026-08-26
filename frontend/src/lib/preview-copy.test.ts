// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { SOURCE_END, SOURCE_START, markdownForSelection } from "@/lib/preview-copy"

const source = "# Heading\n\nFirst **para**.\n\n- one\n- two\n"

function preview() {
  const root = document.createElement("div")
  root.innerHTML = `
    <h1 ${SOURCE_START}="0" ${SOURCE_END}="9">Heading</h1>
    <p ${SOURCE_START}="11" ${SOURCE_END}="26">First para.</p>
    <ul><li ${SOURCE_START}="28" ${SOURCE_END}="33">one</li><li ${SOURCE_START}="34" ${SOURCE_END}="39">two</li></ul>
  `
  document.body.append(root)
  return root
}

function select(from: Element, to: Element) {
  const range = document.createRange()
  range.setStart(from.firstChild!, 0)
  range.setEnd(to.firstChild!, to.textContent!.length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  return selection
}

afterEach(() => { document.body.innerHTML = "" })

describe("what copying from the preview hands over", () => {
  it("gives back the Markdown for one block", () => {
    const root = preview()
    const paragraph = root.querySelector("p")!

    expect(markdownForSelection(source, select(paragraph, paragraph), root)).toBe("First **para**.")
  })

  it("gives back everything between the first block touched and the last", () => {
    const root = preview()

    const across = select(root.querySelector("h1")!, root.querySelectorAll("li")[1])
    expect(markdownForSelection(source, across, root)).toBe(source.slice(0, 39))
  })

  /** Selecting half a sentence still gives the paragraph, which is more than was
      asked for but never something the document does not say. */
  it("rounds out to the block a partial selection sits in", () => {
    const root = preview()
    const paragraph = root.querySelector("p")!
    const range = document.createRange()
    range.setStart(paragraph.firstChild!, 2)
    range.setEnd(paragraph.firstChild!, 6)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    expect(markdownForSelection(source, selection, root)).toBe("First **para**.")
  })

  it("says nothing about a selection outside the preview", () => {
    const root = preview()
    const outside = document.createElement("p")
    outside.textContent = "elsewhere"
    document.body.append(outside)

    expect(markdownForSelection(source, select(outside, outside), root)).toBeNull()
  })

  it("says nothing when nothing is selected", () => {
    const root = preview()
    window.getSelection()!.removeAllRanges()

    expect(markdownForSelection(source, window.getSelection(), root)).toBeNull()
  })

  // A stale offset must not read past the end of the document.
  it("never reads beyond the source it was given", () => {
    const root = preview()
    const paragraph = root.querySelector("p")!
    paragraph.setAttribute(SOURCE_END, String(source.length + 500))

    expect(markdownForSelection(source, select(paragraph, paragraph), root)!.length)
      .toBeLessThanOrEqual(source.length)
  })

  /** Select-all puts the boundary on the container itself, so walking up from it
      finds nothing and a whole-document copy came back empty - which fell through
      to the rendering, the very thing this exists to avoid. */
  it("answers a selection of the whole preview", () => {
    const root = preview()
    const range = document.createRange()
    range.selectNodeContents(root)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    expect(markdownForSelection(source, selection, root)).toBe(source.slice(0, 39))
  })
})
