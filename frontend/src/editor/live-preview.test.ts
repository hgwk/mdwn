// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it } from "vitest"

import { livePreview } from "@/editor/live-preview"

let view: EditorView | null = null

/** The caret's own line always shows its syntax, so a case about hiding has to
    put the caret somewhere else. "elsewhere" is the last line of these fixtures,
    which is why each one has a spare line at the end. */
function show(doc: string, cursor = doc.length) {
  const parent = document.createElement("div")
  document.body.append(parent)
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      selection: { anchor: cursor },
      extensions: [markdown({ extensions: [GFM] }), livePreview()],
    }),
  })
  return view
}

/** What the reader sees, with everything the live preview hides left out. */
const shown = (editor: EditorView) => editor.contentDOM.textContent ?? ""

/** The same, line by line, for anything about where a line begins.
 *
 *  Found by what it holds rather than by index: how many lines the view has
 *  rendered depends on measurement, which jsdom only pretends to do, and an index
 *  into that list made these cases fail once in a full run and pass on their own. */
const lineHolding = (editor: EditorView, fragment: string) =>
  [...editor.contentDOM.querySelectorAll(".cm-line")]
    .map((line) => line.textContent ?? "")
    .find((text) => text.includes(fragment)) ?? "(no line holding it)"

afterEach(() => {
  view?.destroy()
  view = null
  document.body.replaceChildren()
})

describe("the live preview", () => {
  /** The one invariant everything else is built on. Milkdown normalises Markdown
      when it serialises, which is why the formatted view is read-only; this draws
      over the text instead of rewriting it, so the file's bytes stay the reader's
      exactly as typed. */
  it("never changes a single byte of the document", () => {
    const doc = "# Heading\n\nsome **bold** and *thin* and `code`\n\n[a link](https://example.com)\n"
    const editor = show(doc)

    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("hides the hashes of a heading the caret is not on", () => {
    const editor = show("# Heading\n\nbody\n")

    expect(shown(editor)).toContain("Heading")
    expect(shown(editor)).not.toContain("#")
  })

  /** The space between the hashes and the words is part of the syntax, not part
      of the heading. Left behind, it indented every heading by one character -
      measured in the app at 9px against the body text beside it. */
  it("leaves a heading flush with the text around it", () => {
    const editor = show("body\n\n## Two hashes\n\nelsewhere\n")

    expect(lineHolding(editor, "Two hashes")).toBe("Two hashes")
  })

  /** A setext underline is a whole line of syntax. Hiding it left the row behind
      as an empty one, so a document appeared to gain a blank line it had not
      been written with - measured in the app. It stays. */
  it("keeps a setext underline, which is a line of its own", () => {
    const editor = show("Setext heading\n==============\n\nelsewhere\n")

    expect(lineHolding(editor, "Setext heading")).toBe("Setext heading")
    expect(lineHolding(editor, "==")).toBe("==============")
  })

  /** ...and the heading's weight belongs to the words, not to the underline. */
  it("styles a setext heading's words and not its underline", () => {
    const editor = show("Setext heading\n==============\n\nelsewhere\n")
    const rendered = [...editor.contentDOM.querySelectorAll(".cm-line")]

    expect(rendered[0].querySelector(".cm-md-heading")).toBeTruthy()
    expect(rendered[1].querySelector(".cm-md-heading")).toBeNull()
  })

  /** The blank in front of a closing hash belongs to the syntax the same way the
      one after the opening hashes does. Left behind, the heading ended in a space. */
  it("leaves no trailing space where closing hashes were", () => {
    const editor = show("body\n\n# Closed heading #\n\nelsewhere\n")

    expect(lineHolding(editor, "Closed heading")).toBe("Closed heading")
  })

  it("shows the hashes again on the line the caret is on", () => {
    const editor = show("# Heading\n\nbody\n", 3)

    expect(shown(editor)).toContain("# Heading")
  })

  it("hides the asterisks around bold and thin text", () => {
    const editor = show("plain **bold** and *thin* here\n\nelsewhere\n")

    expect(shown(editor)).toContain("bold")
    expect(shown(editor)).toContain("thin")
    expect(shown(editor)).not.toContain("*")
  })

  it("hides the backticks of inline code but keeps the code", () => {
    const editor = show("call `render()` now\n\nelsewhere\n")

    expect(shown(editor)).toContain("render()")
    expect(shown(editor)).not.toContain("`")
  })

  it("shows a link by its text alone", () => {
    const editor = show("see [the guide](https://example.com/guide) for more\n\nelsewhere\n")

    expect(shown(editor)).toContain("the guide")
    expect(shown(editor)).not.toContain("https://example.com/guide")
    expect(shown(editor)).not.toContain("[")
    expect(shown(editor)).not.toContain("](")
  })

  /** A bare address has no link text to stand in for it: the address is the
      text, so hiding it left a hole where the reader had written something. */
  it("keeps a bare address and an autolink's address in view", () => {
    const editor = show("see https://example.com/bare now\n\nand <https://example.com/angle>\n\nelsewhere\n")

    expect(shown(editor)).toContain("see https://example.com/bare now")
    expect(shown(editor)).toContain("https://example.com/angle")
  })

  it("draws a task's box as a checkbox off the caret's line", () => {
    const editor = show("- [ ] open\n- [x] done\n\nelsewhere\n")
    const boxes = [...editor.contentDOM.querySelectorAll<HTMLInputElement>("input[type=checkbox]")]

    expect(boxes.map((box) => box.checked)).toEqual([false, true])
    expect(shown(editor)).not.toContain("[ ]")
    expect(shown(editor)).not.toContain("- [x]")
    expect(shown(editor)).toContain("open")
  })

  it("leaves the task's syntax readable on the caret's line", () => {
    const editor = show("- [ ] open\n\nelsewhere\n", 3)

    expect(editor.contentDOM.querySelector("input[type=checkbox]")).toBeNull()
    expect(shown(editor)).toContain("- [ ] open")
  })

  /** An ordered task keeps its number: it says where the step comes. */
  it("keeps an ordered task's number beside its checkbox", () => {
    const editor = show("1. [ ] first\n\nelsewhere\n")

    expect(editor.contentDOM.querySelector("input[type=checkbox]")).not.toBeNull()
    expect(lineHolding(editor, "first")).toContain("1.")
  })

  it("checks a task when its box is pressed, changing only the box", () => {
    const editor = show("- [ ] open\n\nelsewhere\n")
    const box = editor.contentDOM.querySelector<HTMLInputElement>("input[type=checkbox]")!

    box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))

    expect(editor.state.doc.toString()).toBe("- [x] open\n\nelsewhere\n")
  })

  it("leaves a task alone when its box is right-clicked for a menu", () => {
    const editor = show("- [ ] open\n\nelsewhere\n")
    const box = editor.contentDOM.querySelector<HTMLInputElement>("input[type=checkbox]")!

    box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 2 }))
    box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true }))

    expect(editor.state.doc.toString()).toBe("- [ ] open\n\nelsewhere\n")
  })

  it("does not check a task in a read-only document", () => {
    const parent = document.createElement("div")
    document.body.append(parent)
    view = new EditorView({
      parent,
      state: EditorState.create({
        doc: "- [ ] open\n\nelsewhere\n",
        selection: { anchor: 20 },
        extensions: [markdown({ extensions: [GFM] }), livePreview(), EditorState.readOnly.of(true)],
      }),
    })
    const box = view.contentDOM.querySelector<HTMLInputElement>("input[type=checkbox]")!

    box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))

    expect(view.state.doc.toString()).toBe("- [ ] open\n\nelsewhere\n")
  })

  /** A fenced block is literal text and the fences are part of what it says. */
  it("leaves a fenced code block exactly as written", () => {
    const editor = show("```go\nfunc main() {}\n```\n\nelsewhere\n")

    expect(shown(editor)).toContain("```go")
    expect(shown(editor)).toContain("func main() {}")
  })

  /** The marker is what makes it a list, so it is drawn rather than hidden:
      as a bullet, the way the list reads, and a number as itself. */
  it("draws a bullet list's marker as a bullet and keeps a number", () => {
    const editor = show("- first\n- second\n1. one\n\nelsewhere\n")

    expect(lineHolding(editor, "first")).toBe("• first")
    expect(lineHolding(editor, "one")).toBe("1. one")
  })

  it("shows the marker as typed on the line being written", () => {
    const editor = show("- first\nelsewhere\n", 3)

    expect(lineHolding(editor, "first")).toBe("- first")
  })

  it("draws a quote with its bar and without its marks", () => {
    const editor = show("> quoted words\n\nelsewhere\n")
    const line = [...editor.contentDOM.querySelectorAll(".cm-line")].find((item) => item.textContent?.includes("quoted"))!

    expect(line.textContent).toBe("quoted words")
    expect(line.classList.contains("cm-md-quote")).toBe(true)
  })

  it("draws a rule as a rule", () => {
    const editor = show("above\n\n---\n\nelsewhere\n")

    expect(editor.contentDOM.querySelector(".cm-md-rule")).not.toBeNull()
    expect(shown(editor)).not.toContain("---")
  })

  it("puts code on its own ground, every line of it", () => {
    const editor = show("```\na\nb\n```\n\nelsewhere\n")

    expect(editor.contentDOM.querySelectorAll(".cm-md-codeblock").length).toBe(4)
  })

  it("draws a picture where the document embeds one", () => {
    const editor = show("![a dot](https://example.com/dot.png)\n\nelsewhere\n")
    const image = editor.contentDOM.querySelector<HTMLImageElement>("img.cm-md-image")!

    expect(image.src).toBe("https://example.com/dot.png")
    expect(image.alt).toBe("a dot")
  })

  /** Measured in the app: a picture that failed to load was swapped for its
      label at the widget's own root, which CodeMirror read back as typed text -
      the document became "Image: dot" and autosave wrote that to the file. */
  it("leaves the document's bytes alone when a picture fails to load", async () => {
    const doc = "![dot](https://example.com/missing.png)\n\nelsewhere\n"
    const editor = show(doc)

    editor.contentDOM.querySelector("img.cm-md-image")!.dispatchEvent(new Event("error"))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(editor.contentDOM.querySelector(".cm-md-image-missing")?.textContent).toBe("Image: dot")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("says what a picture was when it cannot be drawn", () => {
    const editor = show("![a dot](dot.png)\n\nelsewhere\n")

    expect(editor.contentDOM.querySelector(".cm-md-image-missing")?.textContent).toBe("Image: a dot")
  })
})

describe("links in the live preview", () => {
  const drawn = (doc: string) => {
    const editor = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc: `caret\n${doc}`, extensions: [markdown({ extensions: [GFM] }), livePreview()] }),
    })
    const line = editor.contentDOM.querySelectorAll(".cm-line")[1]
    const result = { text: line.textContent, links: [...line.querySelectorAll(".cm-md-link")].map((link) => link.textContent) }
    editor.destroy()
    return result
  }

  /** "[note]" with no reference defining it, and Obsidian's "[[note]]", are not
      links; hiding their brackets made what the reader typed disappear. */
  it("keeps the brackets of words that are not a link", () => {
    expect(drawn("see [note] and [[other]]")).toEqual({ text: "see [note] and [[other]]", links: [] })
  })

  it("draws a bare address and an autolink as links", () => {
    expect(drawn("at https://a.com or <https://b.com>").links).toEqual(["https://a.com", "https://b.com"])
  })
})
