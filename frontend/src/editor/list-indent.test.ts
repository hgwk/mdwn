// @vitest-environment jsdom
import { history, undo } from "@codemirror/commands"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState, StateEffect } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { indentListItem, outdentListItem } from "@/editor/list-indent"
import { markdownWriting } from "@/editor/markdown-writing"

function editor(doc: string, at: number) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: at }, extensions: markdownWriting() }) })
  ensureSyntaxTree(view.state, doc.length)
  return view
}

describe("Tab on a list item", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("moves the item with everything nested under it", () => {
    const doc = "- one\n- two\n  - child\n- three\n"
    const view = editor(doc, doc.indexOf("two"))

    expect(indentListItem(view)).toBe(true)
    expect(view.state.doc.toString()).toBe("- one\n  - two\n    - child\n- three\n")

    expect(outdentListItem(view)).toBe(true)
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("nests a numbered item under the one above it, and numbers both lists again", () => {
    const doc = "1. one\n2. two\n3. three\n"
    const view = editor(doc, doc.indexOf("two"))

    indentListItem(view)
    expect(view.state.doc.toString()).toBe("1. one\n   1. two\n2. three\n")

    outdentListItem(view)
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("takes the move and the new numbers back in one undo", () => {
    const doc = "1. one\n2. two\n3. three\n"
    const view = editor(doc, doc.indexOf("two"))
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) })

    indentListItem(view)
    undo(view)

    expect(view.state.doc.toString()).toBe(doc)
  })

  it("leaves a line that is not a list item to the ordinary indent", () => {
    const view = editor("plain text\n", 3)

    expect(indentListItem(view)).toBe(false)
  })

  it("does nothing to an item already at the left edge on Shift-Tab, but keeps the key", () => {
    const doc = "- top\n"
    const view = editor(doc, 3)

    expect(outdentListItem(view)).toBe(true)
    expect(view.state.doc.toString()).toBe(doc)
  })
})
