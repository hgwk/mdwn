// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { documentLocation } from "@/editor/document-location"
import { markdownWriting } from "@/editor/markdown-writing"
import { dragPathType } from "@/lib/tree-drag"

function editor(doc: string) {
  return new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc, selection: { anchor: doc.length },
      extensions: [markdownWriting(), documentLocation.of({ workspacePath: "/w", documentPath: "/w/notes/day.md" })],
    }),
  })
}

function drop(view: EditorView, path: string) {
  const event = new Event("drop", { bubbles: true, cancelable: true })
  Object.defineProperty(event, "dataTransfer", { value: { files: [], types: [dragPathType], getData: (type: string) => (type === dragPathType ? path : "") } })
  view.contentDOM.dispatchEvent(event)
  return event
}

describe("a document dragged from the sidebar into the text", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("becomes a relative link to it", () => {
    const view = editor("See ")
    expect(drop(view, "/w/plans/big plan.md").defaultPrevented).toBe(true)
    // Where it lands is the pointer's place, which jsdom cannot measure.
    expect(view.state.doc.toString().replace("See ", "")).toBe("[big plan](../plans/big%20plan.md)")
  })

  it("is left alone when it is a folder or outside the workspace", () => {
    const view = editor("See ")
    drop(view, "/w/plans")
    drop(view, "/elsewhere/x.md")
    expect(view.state.doc.toString()).toBe("See ")
  })
})
