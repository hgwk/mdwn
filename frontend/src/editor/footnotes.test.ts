// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { footnoteTarget } from "@/editor/footnotes"
import { markdownWriting } from "@/editor/markdown-writing"

const doc = "A claim[^src] here.\n\n`[^src]` in code\n\n[^src]: The source.\n\nend\n"

function editor(at = doc.length) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: at }, extensions: markdownWriting() }) })
  ensureSyntaxTree(view.state, doc.length)
  view.dispatch({})
  return view
}

describe("footnotes", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("draws a reference as its raised label off the caret's line, leaving the text", () => {
    const view = editor()
    const ref = view.contentDOM.querySelector(".cm-md-footnote")

    expect(ref?.textContent).toBe("src")
    expect(view.contentDOM.querySelector(".cm-md-footnote-note")?.textContent).toBe("[^src]")
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("finds the note from a reference and the reference from the note, never in code", () => {
    const state = editor().state

    expect(footnoteTarget(state, "src", true)).toBe(doc.indexOf("[^src]: "))
    expect(footnoteTarget(state, "src", false)).toBe(doc.indexOf("[^src]"))
    expect(footnoteTarget(state, "missing", true)).toBeNull()
  })

  it("leaves an escaped one as the text it is", () => {
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "a \\[^1] b\n\nend\n", selection: { anchor: 12 }, extensions: markdownWriting() }) })

    expect(view.contentDOM.querySelector(".cm-md-footnote")).toBeNull()
  })
})
