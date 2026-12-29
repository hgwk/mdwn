// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"

import { heldPlace, holdPlace } from "@/editor/held-place"

/** jsdom lays nothing out, so the lines are given heights: the held one stands
    40px lower after the change than before it. */
let view: EditorView | null = null
afterEach(() => {
  vi.restoreAllMocks()
  view?.destroy()
  view = null
})

function changedOutside() {
  const editor = view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: "one\ntwo\nthree", extensions: heldPlace }),
  })
  editor.scrollDOM.scrollTop = 100
  let top = 0
  const line = editor.state.doc.line(2)
  vi.spyOn(editor, "viewportLineBlocks", "get").mockReturnValue([{ from: line.from, to: line.to, top: 0 } as never])
  vi.spyOn(editor, "lineBlockAt").mockImplementation(() => ({ top }) as never)
  holdPlace(editor)
  editor.dispatch({ changes: { from: 0, insert: "new\n" } })
  top = 40
  /** Heights came to be known, as they do on scrolling to text not drawn before. */
  const measured = () => {
    for (const listener of editor.state.facet(EditorView.updateListener)) listener({ view: editor, geometryChanged: true, docChanged: false } as never)
  }
  return { editor, measured }
}

it("keeps the line where it was when heights change", () => {
  const { editor, measured } = changedOutside()

  measured()

  expect(editor.scrollDOM.scrollTop).toBe(140)
})

it.each(["wheel", "mousedown", "keydown", "touchstart"])("lets go on %s, in the margins too, so the page is not pulled back", (type) => {
  const { editor, measured } = changedOutside()

  editor.scrollDOM.dispatchEvent(new Event(type))
  measured()

  expect(editor.scrollDOM.scrollTop).toBe(100)
})
