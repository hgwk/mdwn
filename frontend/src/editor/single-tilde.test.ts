// @vitest-environment jsdom
import { forceParsing } from "@codemirror/language"
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { toggleStrikethrough } from "@/editor/text-marks"

let view: EditorView | null = null
afterEach(() => { view?.destroy(); view = null })

function show(doc: string) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: `${doc}\n\nend`, selection: { anchor: doc.length + 3 }, extensions: markdownWriting() }),
  })
  forceParsing(view, view.state.doc.length, 5000)
  return view
}
const struck = (doc: string) => [...show(doc).contentDOM.querySelectorAll(".cm-md-strikethrough")].map((drawn) => drawn.textContent)

describe("words between single tildes", () => {
  it("are struck through, as GitHub draws them", () => {
    expect(struck("a ~gone~ b, ~~both~~")).toEqual(["gone", "both"])
    expect(view!.contentDOM.querySelector(".cm-line")!.textContent).toBe("a gone b, both")
    expect(view!.state.doc.line(1).text).toBe("a ~gone~ b, ~~both~~")
  })

  it("may be followed by a particle, as Korean writes one", () => {
    expect(struck("~옛 이름~은 쓰지 않는다")).toEqual(["옛 이름"])
  })

  it("are struck through in a table's cell", () => {
    expect(struck("| a |\n| - |\n| ~gone~ |")).toEqual(["gone"])
  })

  /** GitHub strikes these through as well, and what is left reads as another
      number: "1~2" with its tilde hidden is "12". */
  it.each(["1~2일, 3~4일", "2일~3일, 5일~6일", "~10명, 5~6명", "H~2~O"])("are not found in %s", (written) => {
    expect(struck(written)).toEqual([])
    expect(view!.contentDOM.querySelector(".cm-line")!.textContent).toBe(written)
  })

  it.each(["~a~~", "~~a~", "~ a ~", "`~a~`", "\\~a~", "~/bin and ~/lib"])("need one on each side: %s", (written) => {
    expect(struck(written)).toEqual([])
  })

  it("lose them to the strikethrough command, which writes two", () => {
    const editor = show("a ~gone~ b")
    editor.dispatch({ selection: EditorSelection.single(3, 7) })
    toggleStrikethrough(editor)
    expect(editor.state.doc.line(1).text).toBe("a gone b")
    toggleStrikethrough(editor)
    expect(editor.state.doc.line(1).text).toBe("a ~~gone~~ b")
  })
})
