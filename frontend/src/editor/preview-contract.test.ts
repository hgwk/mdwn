// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { createMarkdownPreview } from "@/editor/create-editor"
import { PREVIEW_BLOCK_SELECTOR } from "@/editor/preview-markup"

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

/** The words, not the spacing. Two renderers lay the same document out with
    different whitespace between blocks - one put nothing between a list item and
    its nested list, the other a newline - and neither is what a reader is
    promised. */
const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, " ").trim() ?? null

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

    expect([...doc.querySelectorAll("ul > li")].map((item) => text(item))).toEqual(["a", "b b1", "b1"])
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

  /** The position memory keeps the reader's place as the index of the block that
      was at the top, so it has to be able to find the blocks. It looked for
      ".ProseMirror > *", which the previous renderer produced and this one does
      not: measured after the swap, every document opened at the top and no place
      was ever recorded. The selector lives with the renderer now, so the two
      cannot drift apart again. */
  it("lays its blocks out where the position memory looks for them", async () => {
    const doc = await preview("# One\n\nFirst.\n\nSecond.\n\n- a\n")

    const blocks = [...doc.querySelectorAll(PREVIEW_BLOCK_SELECTOR)]
    expect(blocks.map((block) => block.tagName.toLowerCase())).toEqual(["h1", "p", "p", "ul"])
  })

  it("is a document nobody can type into", async () => {
    const doc = await preview("# Heading\n")

    expect(doc.getAttribute("role")).toBe("document")
    expect(doc.getAttribute("aria-readonly")).toBe("true")
    expect(doc.getAttribute("contenteditable")).toBe("false")
  })

  /** And does not name itself. The scroller that holds it is the focusable thing
      a reader lands on and it carries the name "Formatted Markdown preview";
      measured in the running app, the document inside carried the same one, so
      moving into the preview announced it twice. The role says what this is. */
  it("leaves the naming to the scroller that holds it", async () => {
    const doc = await preview("# Heading\n")

    expect(doc.getAttribute("aria-label")).toBeNull()
    expect(doc.getAttribute("aria-labelledby")).toBeNull()
  })
})

/** Where the current renderer's answers live. The stylesheet reads these, so
    anything replacing the renderer either produces them or brings the stylesheet
    with it. Re-pointed once already, when the renderer changed - which is what
    this group is for. */
describe("how the current renderer marks it", () => {
  /** A language-xxx class on the code element, where every other Markdown
      renderer puts it, rather than the attribute the previous one invented. */
  it("names a fence's language with a class on the code", async () => {
    const doc = await preview("```ts\nconst a = 1\n```\n")

    expect(doc.querySelector("pre code")?.className).toBe("language-ts")
  })

  /** Native markers now. Nothing hands the stylesheet a bullet to draw, so the
      li:before rules that used to draw one have to be gone or every item gets
      two - one from the browser and one from the sheet. */
  it("leaves the markers to the browser", async () => {
    const doc = await preview("- a\n\n1. one\n")

    expect(doc.querySelector("ul li")?.getAttribute("data-label")).toBeNull()
    expect(doc.querySelector("ul li")?.getAttribute("data-list-type")).toBeNull()
  })

  /** A task is a real checkbox, disabled. This closes a gap the previous renderer
      had: it marked state with an attribute only a stylesheet could see, so a
      screen reader was read the text and told nothing about whether it was done. */
  it("makes a task a disabled checkbox that reports its own state", async () => {
    const doc = await preview("- [ ] undone\n- [x] done\n")
    const boxes = [...doc.querySelectorAll<HTMLInputElement>("input[type=checkbox]")]

    expect(boxes).toHaveLength(2)
    expect(boxes.every((box) => box.disabled)).toBe(true)
    expect(boxes.map((box) => box.checked)).toEqual([false, true])
  })

  it("puts the header row in a thead and the alignment in a style", async () => {
    const doc = await preview("| Left | Right |\n| :--- | ----: |\n| a | 1 |\n")

    expect(doc.querySelector("thead th")).not.toBeNull()
    expect(doc.querySelector("th")?.style.textAlign).toBe("left")
  })

  /** No paragraph inside a cell or a tight list item, so the stylesheet's rules
      for flattening those are dead weight rather than load-bearing. */
  it("does not wrap cell and tight item content in paragraphs", async () => {
    const doc = await preview("| Left |\n| --- |\n| a |\n\n- item\n")

    expect(doc.querySelector("td > p")).toBeNull()
    expect(doc.querySelector("li > p")).toBeNull()
  })

  /** Slugs are GitHub's now: lowercased, punctuation dropped, a repeat suffixed
      "-1". The previous renderer kept punctuation and suffixed "-#2", so a
      fragment link written against a heading with punctuation in it resolves
      differently than it did - which is the one thing in this swap a reader
      could have written down and relied on. */
  it("slugs a heading the way GitHub would", async () => {
    const doc = await preview("# Hello, World!\n\n## A B\n\n## A B\n")

    expect(doc.querySelector("h1")?.id).toBe("hello-world")
    expect([...doc.querySelectorAll("h2")].map((heading) => heading.id)).toEqual(["a-b", "a-b-1"])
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
