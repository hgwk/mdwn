// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

function editor(doc: string) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: markdownWriting() }) })
  ensureSyntaxTree(view.state, doc.length)
  view.dispatch({})
  return view
}

describe("mathematics", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("is drawn by KaTeX off the caret's line, leaving the TeX in the document", async () => {
    const doc = "Area $\\pi r^2$ and\n\n$$E = mc^2$$\n\nend\n"
    const view = editor(doc)

    expect(view.contentDOM.querySelectorAll(".cm-md-math").length).toBe(2)
    await expect.poll(() => view.contentDOM.querySelectorAll(".cm-md-math .katex").length).toBe(2)
    expect(view.contentDOM.querySelector(".cm-md-math-display")).not.toBeNull()
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("leaves prices, escaped dollars and code alone", () => {
    const view = editor("It costs $5 and $6, a \\$literal\\$, `$x$`\n\nend\n")

    expect(view.contentDOM.querySelectorAll(".cm-md-math")).toHaveLength(0)
  })

  it("draws a display block over several lines as one, and its TeX with the caret in it", async () => {
    const doc = "$$\n\\frac{1}{2}\n$$\n\nend\n"
    const view = editor(doc)

    await expect.poll(() => view.contentDOM.querySelectorAll(".cm-md-math-display .katex").length).toBe(1)
    view.dispatch({ selection: { anchor: 4 }, userEvent: "select" })
    expect(view.contentDOM.querySelector(".cm-md-math-display")).toBeNull()
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("leaves dollars inside a fenced block alone", () => {
    const view = editor("```\n$$\nx\n$$\n```\n\nend\n")

    expect(view.contentDOM.querySelector(".cm-md-math-display")).toBeNull()
  })

  it("draws a formula on a line that starts with inline code", () => {
    const view = editor("`n` grows as $n^2$\n\nend\n")

    expect(view.contentDOM.querySelectorAll(".cm-md-math")).toHaveLength(1)
  })

  it("finds a display block again once a fence above it is typed a key at a time, and closes", () => {
    const doc = "\n\n$$\nx\n$$\n\nend\n"
    const view = editor(doc)
    expect(view.contentDOM.querySelectorAll(".cm-md-math-display")).toHaveLength(1)

    for (const key of "```") view.dispatch({ changes: { from: view.state.selection.main.head === doc.length ? 0 : 0, insert: key } })
    expect(view.contentDOM.querySelectorAll(".cm-md-math-display")).toHaveLength(0)
  })

  it("does not take a fence with an info string as a closing one", () => {
    const view = editor("```\n```bash\n```\n\n$$\nx\n$$\n\nend\n")

    expect(view.contentDOM.querySelectorAll(".cm-md-math-display")).toHaveLength(1)
  })

  it("does not run on over a heading or a code block from one left open", () => {
    const view = editor("$$\nx + 1\n\n## Next\n\n$$\ny\n$$\n\n$$\nz\n\n```js\n$$\n```\n\nend\n")

    expect(view.contentDOM.querySelectorAll(".cm-md-math-display")).toHaveLength(1)
    expect(view.contentDOM.textContent).toContain("Next")
  })
})
