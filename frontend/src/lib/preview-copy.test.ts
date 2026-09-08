// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { SOURCE_END, SOURCE_START, htmlForSelection, markdownForSelection } from "@/lib/preview-copy"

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

  /** The clipboard carries several flavours at once, and this pane was filling
      only one. preventDefault cancels the ones the browser would have supplied,
      including the text/html of the rendered selection, and the handler put a
      single text/plain in their place - so Google Docs, Word and Slack, which
      prefer text/html and fall back to plain, received the Markdown source and
      pasted it literally. Measured in the running app on a document of heading,
      bold, code, a list and a table: defaultPrevented true, types ["text/plain"],
      text/html absent.

      The plain flavour stays the document's own text, which is the point of this
      module. The html flavour is what the reader is looking at, so each target
      takes what it understands.

      Both describe the same blocks. Anything else and one copy would paste two
      different things depending on where it landed. */
  it("hands the same block over as HTML", () => {
    const root = preview()
    const paragraph = root.querySelector("p")!

    const html = htmlForSelection(select(paragraph, paragraph), root)!

    expect(html).toContain("<p")
    expect(html).toContain("First para.")
    expect(html).not.toContain("Heading")
  })

  it("covers the same span as the Markdown does", () => {
    const root = preview()
    const heading = root.querySelector("h1")!
    const secondItem = root.querySelectorAll("li")[1] as HTMLElement

    const markdown = markdownForSelection(source, select(heading, secondItem), root)!
    const html = htmlForSelection(select(heading, secondItem), root)!

    expect(markdown).toBe(source.slice(0, 39))
    expect(html).toContain("Heading")
    expect(html).toContain("one")
    expect(html).toContain("two")
  })

  /** The real preview puts offsets on a list and on every item inside it, so
      collecting every element that has them would hand the items over twice -
      once inside the list and once beside it. */
  it("does not repeat a block that sits inside another", () => {
    const root = document.createElement("div")
    root.innerHTML = `
      <ul ${SOURCE_START}="28" ${SOURCE_END}="39"><li ${SOURCE_START}="28" ${SOURCE_END}="33">one</li><li ${SOURCE_START}="34" ${SOURCE_END}="39">two</li></ul>
    `
    document.body.append(root)
    const items = root.querySelectorAll("li")

    const html = htmlForSelection(select(items[0], items[1] as HTMLElement), root)!

    expect(html.match(/<ul/g)).toHaveLength(1)
    expect(html.match(/one/g)).toHaveLength(1)
  })

  it("says nothing where the Markdown says nothing", () => {
    const root = preview()
    const outside = document.createElement("p")
    outside.textContent = "elsewhere"
    document.body.append(outside)

    expect(markdownForSelection(source, select(outside, outside), root)).toBeNull()
    expect(htmlForSelection(select(outside, outside), root)).toBeNull()
  })
})

