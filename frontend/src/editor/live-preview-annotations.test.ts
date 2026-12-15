// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it } from "vitest"

import { liveInlineHtml } from "@/editor/inline-html"
import { livePreview } from "@/editor/live-preview"

/** What the live preview draws over a line's syntax besides emphasis and
    headings: escapes, link targets on hover, callouts. The caret sits on the
    last line unless a case says otherwise, so the others are drawn. */
let view: EditorView | null = null

function show(doc: string, cursor = doc.length) {
  const parent = document.createElement("div")
  document.body.append(parent)
  view = new EditorView({
    parent,
    state: EditorState.create({ doc, selection: { anchor: cursor }, extensions: [markdown({ extensions: [GFM] }), livePreview(), liveInlineHtml] }),
  })
  return view
}

const lineHolding = (editor: EditorView, fragment: string) =>
  [...editor.contentDOM.querySelectorAll(".cm-line")]
    .map((line) => line.textContent ?? "")
    .find((text) => text.includes(fragment)) ?? "(no line holding it)"

afterEach(() => {
  view?.destroy()
  view = null
  document.body.replaceChildren()
})

describe("the live preview's annotations", () => {
  it("hides the backslash of an escape off the caret's line, and shows it on it", () => {
    expect(lineHolding(show("a \\*star\\* b\n\nelsewhere\n"), "star")).toBe("a *star* b")
    expect(lineHolding(show("a \\*star\\* b\n", 0), "star")).toBe("a \\*star\\* b")
  })

  it("puts a link's hidden target on the link, to show on hover", () => {
    const editor = show("[docs](https://example.com/a)\n\nelsewhere\n")

    expect(editor.contentDOM.querySelector(".cm-md-link")?.getAttribute("title")).toBe("https://example.com/a")
  })

  it("draws a callout's type as its label, and keeps the text", () => {
    const doc = "> [!WARNING] Careful\n> body\n\nelsewhere\n"
    const editor = show(doc)

    expect(lineHolding(editor, "Careful")).toBe("Warning Careful")
    expect(editor.contentDOM.querySelectorAll(".cm-md-callout-warning")).toHaveLength(2)
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("draws a highlight and a key as what they are, the tags out of the way", () => {
    const doc = "Press <kbd>Cmd</kbd> to <mark>see</mark> `<mark>code</mark>`\n\nelsewhere\n"
    const editor = show(doc)

    expect(lineHolding(editor, "Press")).toBe("Press Cmd to see <mark>code</mark>")
    expect(editor.contentDOM.querySelector(".cm-md-html-kbd")?.textContent).toBe("Cmd")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("sizes a picture written the way Obsidian sizes one, and keeps the text", () => {
    const doc = "![Diagram|240](https://example.com/d.png)\n\nelsewhere\n"
    const image = show(doc).contentDOM.querySelector<HTMLImageElement>("img.cm-md-image")!

    expect([image.alt, image.style.width]).toEqual(["Diagram", "240px"])
    expect(view!.state.doc.toString()).toBe(doc)
  })

  it("does not draw a one-word footnote as a link reference", () => {
    const editor = show("[^1]: Ibid.\n\nelsewhere\n")

    expect(lineHolding(editor, "Ibid")).toBe("[^1]: Ibid.")
    expect(editor.contentDOM.querySelector(".cm-md-link")).toBeNull()
  })

  it("draws Obsidian's ==highlight==, and leaves a comparison alone", () => {
    const doc = "A ==key point== where a == b and `==code==`\n\nelsewhere\n"
    const editor = show(doc)

    expect(lineHolding(editor, "key point")).toBe("A key point where a == b and ==code==")
    expect(lineHolding(show("one ==a== letter\n\nelsewhere\n"), "letter")).toBe("one a letter")
    expect(editor.contentDOM.querySelector(".cm-md-html-mark")?.textContent).toBe("key point")
  })

  it("draws the opening field block as itself, not as a rule and a heading", () => {
    const editor = show("---\ntitle: x\n---\n# Real\n\nelsewhere\n")

    expect(editor.contentDOM.querySelectorAll(".cm-md-frontmatter")).toHaveLength(3)
    expect(lineHolding(editor, "title")).toBe("title: x")
    expect(editor.contentDOM.querySelector(".cm-md-rule")).toBeNull()
    expect(lineHolding(editor, "Real")).toBe("Real")
  })
})
