// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { createMarkdownPreview } from "@/editor/create-editor"

/**
 * What the formatted preview turns Markdown into, measured against the renderer
 * MDWN ships today.
 *
 * Written to be re-run against a different renderer. The first group is what a
 * reader gets and has to keep holding whatever draws it; the second records how
 * this renderer marks things, which the stylesheet and the accessibility pass
 * both read, and which a replacement is free to do differently as long as
 * whatever reads it moves too. Splitting them is the point: without the split a
 * swap either looks like it broke everything or hides a real loss.
 */

const mounted: { root: HTMLElement; destroy: () => Promise<void> }[] = []

async function preview(source: string) {
  const root = document.createElement("div")
  document.body.append(root)
  const instance = await createMarkdownPreview(root, source)
  mounted.push({ root, destroy: instance.destroy })
  return root.querySelector<HTMLElement>("[role=document]") ?? root
}

afterEach(async () => {
  for (const { root, destroy } of mounted.splice(0)) {
    await destroy()
    root.remove()
  }
})

const text = (node: Element | null) => node?.textContent ?? null

describe("what a reader gets from the preview", () => {
  it("makes each heading level its own element", async () => {
    const doc = await preview("# One\n\n## Two\n\n###### Six\n")

    expect(text(doc.querySelector("h1"))).toBe("One")
    expect(text(doc.querySelector("h2"))).toBe("Two")
    expect(text(doc.querySelector("h6"))).toBe("Six")
  })

  /** A link to a fragment in the same document is resolved by looking for this
      id, so whatever renders headings has to put one on them. */
  it("gives every heading an id to be linked to", async () => {
    const doc = await preview("# One\n\n## Two\n")

    const headings = [...doc.querySelectorAll("h1,h2")]
    expect(headings).toHaveLength(2)
    expect(headings.every((heading) => heading.id.length > 0)).toBe(true)
  })

  it("marks emphasis, strikethrough and inline code", async () => {
    const doc = await preview("Plain **bold** *italic* ~~struck~~ `code` end.\n")

    expect(text(doc.querySelector("strong"))).toBe("bold")
    expect(text(doc.querySelector("em"))).toBe("italic")
    expect(text(doc.querySelector("del"))).toBe("struck")
    expect(text(doc.querySelector("code"))).toBe("code")
  })

  it("keeps a fenced block's text exactly, inside a preformatted block", async () => {
    const doc = await preview("```ts\nconst a = 1\n```\n")

    expect(text(doc.querySelector("pre code"))).toBe("const a = 1")
  })

  it("nests lists the way they were written", async () => {
    const doc = await preview("- a\n- b\n  - b1\n\n1. one\n2. two\n")

    expect([...doc.querySelectorAll("ul > li")].map((item) => text(item))).toEqual(["a", "bb1", "b1"])
    expect(text(doc.querySelector("ul ul li"))).toBe("b1")
    expect([...doc.querySelectorAll("ol > li")].map((item) => text(item))).toEqual(["one", "two"])
  })

  it("carries a task item's text and its state separately from the other items", async () => {
    const doc = await preview("- [ ] undone\n- [x] done\n")
    const items = [...doc.querySelectorAll("li")]

    expect(items.map((item) => text(item))).toEqual(["undone", "done"])
    expect(new Set(items.map((item) => checkedState(item))).size).toBe(2)
  })

  it("builds a table with its header cells, alignment and contents", async () => {
    const doc = await preview("| Left | Right |\n| :--- | ----: |\n| a | 1 |\n| b | 2 |\n")

    expect([...doc.querySelectorAll("th")].map((cell) => text(cell))).toEqual(["Left", "Right"])
    expect([...doc.querySelectorAll("td")].map((cell) => text(cell))).toEqual(["a", "1", "b", "2"])
    const [left, right] = [...doc.querySelectorAll("th")]
    expect(alignmentOf(left)).toBe("left")
    expect(alignmentOf(right)).toBe("right")
  })

  it("quotes, rules, links and hard breaks", async () => {
    const doc = await preview("> quoted\n\n---\n\n[text](https://example.com/x)\n\nline  \nbroken\n")

    expect(text(doc.querySelector("blockquote"))).toBe("quoted")
    expect(doc.querySelector("hr")).not.toBeNull()
    expect(doc.querySelector("a")?.getAttribute("href")).toBe("https://example.com/x")
    expect(doc.querySelector("br")).not.toBeNull()
  })

  /** The one that matters most to get wrong quietly. A script tag in a document
      is shown, not run: MDWN opens whatever is on disk, and a Markdown file is
      not a licence to execute. */
  it("shows raw HTML rather than running it", async () => {
    const doc = await preview("<b>bold</b> <script>alert(1)</script>\n")

    expect(doc.querySelector("script")).toBeNull()
    expect(doc.querySelector("b")).toBeNull()
    expect(doc.textContent).toContain("<script>")
    expect(doc.textContent).toContain("<b>")
  })

  it("is a document nobody can type into", async () => {
    const doc = await preview("# Heading\n")

    expect(doc.getAttribute("role")).toBe("document")
    expect(doc.getAttribute("aria-readonly")).toBe("true")
    expect(doc.getAttribute("contenteditable")).toBe("false")
  })
})

/** Where the current renderer's answers live. The stylesheet draws list markers
    and task boxes from these attributes, so anything replacing the renderer
    either produces them or brings the stylesheet with it. */
describe("how the current renderer marks it", () => {
  it("names a fence's language in an attribute rather than a class", async () => {
    const doc = await preview("```ts\nconst a = 1\n```\n")

    expect(doc.querySelector("pre")?.getAttribute("data-language")).toBe("ts")
  })

  /** No marker text in the DOM: the bullet and the number are drawn by CSS from
      data-label, so a renderer that emits native list markers instead needs the
      stylesheet's li:before rules taken back out or every item gets two. */
  it("hands the stylesheet the marker to draw", async () => {
    const doc = await preview("- a\n\n1. one\n")

    expect(doc.querySelector("ul li")?.getAttribute("data-label")).toBe("•")
    expect(doc.querySelector("ol li")?.getAttribute("data-label")).toBe("1.")
    expect(doc.querySelector("ul li")?.getAttribute("data-list-type")).toBe("bullet")
  })

  /** A task item is a list item with two attributes, not a checkbox. Nothing
      here carries the state to assistive technology - no input, no role, no
      aria-checked - so a screen reader is read the text and told nothing about
      whether it is done. Recorded as it is rather than as it should be: it is a
      gap to close deliberately, not to discover by accident in a swap. */
  it("marks a task with attributes a stylesheet can see and a screen reader cannot", async () => {
    const doc = await preview("- [ ] undone\n- [x] done\n")
    const [undone, done] = [...doc.querySelectorAll("li")]

    expect(undone.getAttribute("data-item-type")).toBe("task")
    expect(undone.getAttribute("data-checked")).toBe("false")
    expect(done.getAttribute("data-checked")).toBe("true")
    expect(doc.querySelector("input")).toBeNull()
    expect(doc.querySelector("[aria-checked]")).toBeNull()
  })

  /** No thead: the header row sits in the body wearing an attribute, and the
      alignment is an inline style rather than a class. */
  it("puts the header row in the body and the alignment in a style", async () => {
    const doc = await preview("| Left | Right |\n| :--- | ----: |\n| a | 1 |\n")

    expect(doc.querySelector("thead")).toBeNull()
    expect(doc.querySelector("tbody tr")?.getAttribute("data-is-header")).toBe("true")
    expect(doc.querySelector("th")?.style.textAlign).toBe("left")
  })

  /** Cell and item text is wrapped in a paragraph, which the stylesheet flattens
      with a zero margin on li > p and inside cells. */
  it("wraps block content in paragraphs inside cells and items", async () => {
    const doc = await preview("| Left |\n| --- |\n| a |\n\n- item\n")

    expect(doc.querySelector("td > p")).not.toBeNull()
    expect(doc.querySelector("li > p")).not.toBeNull()
  })

  /** Slugs are this renderer's own: lowercased and hyphenated, but punctuation
      is kept where GitHub would drop it, and a repeat gets a "-#2" suffix. A
      replacement will almost certainly disagree, and every fragment link in
      every document a reader has written depends on the answer. */
  it("keeps punctuation in a heading's id and numbers a repeat", async () => {
    const doc = await preview("# Hello, World!\n\n## A B\n\n## A B\n")

    expect(doc.querySelector("h1")?.id).toBe("hello,-world!")
    expect([...doc.querySelectorAll("h2")].map((heading) => heading.id)).toEqual(["a-b", "a-b-#2"])
  })
})

/** Reads the state however the renderer of the day reports it, so the
    reader-facing test above does not have to know. */
function checkedState(item: Element): string | null {
  const input = item.querySelector("input[type=checkbox]")
  if (input) return String((input as HTMLInputElement).checked)
  return item.getAttribute("data-checked") ?? item.getAttribute("aria-checked")
}

function alignmentOf(cell: Element): string {
  const inline = (cell as HTMLElement).style.textAlign
  if (inline) return inline
  return getComputedStyle(cell).textAlign
}
