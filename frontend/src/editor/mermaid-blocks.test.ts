// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { liveDiagrams } from "@/editor/mermaid-blocks"

const doc = "Top\n\n```mermaid\ngraph TD\n  A --> B\n```\n\n```js\nnot a diagram\n```\n\nend\n"

function editor(at: number) {
  return new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: at }, extensions: liveDiagrams }) })
}

describe("mermaid diagrams", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("stand in for a mermaid block off the caret, and only a mermaid block", () => {
    const view = editor(doc.length)

    expect(view.contentDOM.querySelectorAll(".cm-md-diagram")).toHaveLength(1)
    expect(view.contentDOM.textContent).toContain("not a diagram")
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("give way to the text with the caret inside the block", () => {
    const view = editor(doc.indexOf("A -->"))

    expect(view.contentDOM.querySelector(".cm-md-diagram")).toBeNull()
  })

  it("appear once the opening fence is finished being typed", () => {
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "```\nx\n```\n\nend\n", selection: { anchor: 13 }, extensions: liveDiagrams }) })
    view.dispatch({ changes: { from: 3, insert: "mermaid" } })

    expect(view.contentDOM.querySelectorAll(".cm-md-diagram")).toHaveLength(1)
  })
})
