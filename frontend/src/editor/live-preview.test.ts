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

  /** A fenced block is literal text and the fences are part of what it says. */
  it("leaves a fenced code block exactly as written", () => {
    const editor = show("```go\nfunc main() {}\n```\n\nelsewhere\n")

    expect(shown(editor)).toContain("```go")
    expect(shown(editor)).toContain("func main() {}")
  })

  it("keeps a list marker, which is what makes it a list", () => {
    const editor = show("- first\n- second\n\nelsewhere\n")

    expect(shown(editor)).toContain("- first")
  })
})
