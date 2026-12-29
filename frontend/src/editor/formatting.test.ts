import { EditorSelection, EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import { toggleBold, toggleItalic } from "@/editor/emphasis"
import { insertLink } from "@/editor/formatting"

/** A document with the selection written into it: [ and ] mark a range, | a
    caret. Each command runs against a bare state, which is all it touches. */
function run(command: typeof toggleBold, marked: string): string {
  const from = marked.search(/[[|]/)
  const caret = marked[from] === "|"
  const text = marked.replace(/[[\]|]/, "").replace(/[\]]/, "")
  const to = caret ? from : marked.indexOf("]") - 1
  let state = EditorState.create({ doc: text, selection: EditorSelection.range(from, to) })
  command({ state, dispatch: (tr) => { state = tr.state } })
  const range = state.selection.main
  const doc = state.doc.toString()
  if (range.empty) return `${doc.slice(0, range.from)}|${doc.slice(range.from)}`
  return `${doc.slice(0, range.from)}[${doc.slice(range.from, range.to)}]${doc.slice(range.to)}`
}

describe("formatting commands", () => {
  it("wraps a selection in bold and keeps it selected", () => {
    expect(run(toggleBold, "say [this] now")).toBe("say **[this]** now")
  })

  it("unwraps a selection that is already bold", () => {
    expect(run(toggleBold, "say **[this]** now")).toBe("say [this] now")
    expect(run(toggleBold, "say [**this**] now")).toBe("say [this] now")
  })

  it("puts the caret between a fresh pair when nothing is selected", () => {
    expect(run(toggleBold, "say | now")).toBe("say **|** now")
    expect(run(toggleItalic, "say | now")).toBe("say *|* now")
  })

  /** The asterisks of bold are not an italic's: taking one away would turn the
      bold into italic text with a stray asterisk. */
  it("italicises bold text rather than eating one of its asterisks", () => {
    expect(run(toggleItalic, "say **[this]** now")).toBe("say ***[this]*** now")
    expect(run(toggleItalic, "say ***[this]*** now")).toBe("say **[this]** now")
    expect(run(toggleBold, "say *[this]* now")).toBe("say ***[this]*** now")
  })

  it("makes a link of the selection with the caret where the address goes", () => {
    expect(run(insertLink, "see [the guide] here")).toBe("see [the guide](|) here")
  })

  it("makes a link of a selected address with the caret on its text", () => {
    expect(run(insertLink, "see [https://example.com] here")).toBe("see [|](https://example.com) here")
  })

  it("inserts an empty link with the caret on its text", () => {
    expect(run(insertLink, "see | here")).toBe("see [|]() here")
  })

  it("does nothing to a read-only document", () => {
    let state = EditorState.create({ doc: "a", extensions: EditorState.readOnly.of(true) })
    const handled = toggleBold({ state, dispatch: (tr) => { state = tr.state } })
    expect(handled).toBe(false)
    expect(state.doc.toString()).toBe("a")
  })

  /** A triple-click takes the line break with it, ending on the next line. */
  it("keeps the closing marks on the selected line, not the next", () => {
    expect(run(toggleBold, "[one\n]two")).toBe("**[one]**\ntwo")
  })

  /** A line break is one position in CodeMirror and two characters in CRLF. */
  it("puts the caret inside the parentheses in a CRLF document", () => {
    let state = EditorState.create({
      doc: "a\r\nb", selection: EditorSelection.range(0, 3), extensions: EditorState.lineSeparator.of("\r\n"),
    })
    insertLink({ state, dispatch: (tr) => { state = tr.state } })
    expect(state.doc.toString()).toBe("[a\nb]()")
    expect(state.selection.main.head).toBe(state.doc.length - 1)
  })
})
