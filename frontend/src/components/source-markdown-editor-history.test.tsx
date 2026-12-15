// @vitest-environment jsdom
import { undo } from "@codemirror/commands"
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { forgetHistories } from "@/lib/editor-history"

function show(content: string) {
  const result = render(
    <SourceMarkdownEditor documentSession={1} content={content} onChange={() => {}} />,
  )
  const view = EditorView.findFromDOM(result.container.querySelector<HTMLElement>(".cm-editor")!)!
  return { ...result, view }
}

describe("undo after the text has been replaced from disk", () => {
  afterEach(() => { cleanup(); forgetHistories() })

  /** Replacing the text is how the app answers "use the version on disk" - the
      reader's own choice, made in a banner with two buttons. Leaving that
      replacement in the undo history made one reflexive keystroke put the
      abandoned text back, and autosave then wrote it over the file the reader
      had just chosen to keep. Measured in the app: a file rewritten outside to
      "REPLACED FROM OUTSIDE" was gone after a single undo. */
  it("leaves nothing to undo once the text came from disk", () => {
    const first = show("mine\n")
    first.view.dispatch({ changes: { from: first.view.state.doc.length, insert: "edited" } })

    first.rerender(
      <SourceMarkdownEditor documentSession={1} content={"from disk\n"} onChange={() => {}} />,
    )
    undo(first.view)

    expect(first.view.state.doc.toString()).toBe("from disk\n")
  })

  /** Undo has to keep working for ordinary editing; the history is only dropped
      where the text stopped being the reader's. */
  it("still undoes the reader's own edit", () => {
    const { view } = show("mine\n")
    view.dispatch({ changes: { from: view.state.doc.length, insert: "edited" } })

    undo(view)

    expect(view.state.doc.toString()).toBe("mine\n")
  })

  it("clears history when disk changed only the line-ending format", () => {
    const first = show("mine\n")
    first.view.dispatch({ changes: { from: first.view.state.doc.length, insert: "edited" } })

    first.rerender(
      <SourceMarkdownEditor documentSession={1} content={"mine\r\nedited"} onChange={() => {}} />,
    )
    undo(first.view)

    expect(first.view.state.doc.sliceString(0, first.view.state.doc.length, first.view.state.lineBreak)).toBe("mine\r\nedited")
  })

  /** The effect above notices a different *text*, and a different document is
      not always a different text. Two documents holding the same text left the
      previous one's history in place: measured by calling undo directly with
      the editor kept across the change, it returned true and put "X" - the text
      before the edit, belonging to the document the reader had left - into the
      one now in front of them, which autosave then wrote to that file.

      app.tsx keys the editor per document and its comment calls that key
      load-bearing for exactly this. It is: with the key replaced by a constant
      every one of the 947 tests still passed, because nothing here answered for
      the case the key was covering. The editor answers for it now, and the key
      stays as the outer half. */
  it("leaves nothing to undo when the next document holds the same text", () => {
    const first = show("X\n")
    first.view.dispatch({ changes: { from: 0, insert: "EDIT " } })
    expect(first.view.state.doc.toString()).toBe("EDIT X\n")

    first.rerender(
      <SourceMarkdownEditor documentSession={2} content={"EDIT X\n"} onChange={() => {}} />,
    )

    expect(undo(first.view)).toBe(false)
    expect(first.view.state.doc.toString()).toBe("EDIT X\n")
  })

  /** Same document, same text, no reason to drop anything: this is the ordinary
      re-render, and taking the history there would cost the reader their undo
      for nothing. */
  it("keeps the history when the same document re-renders", () => {
    const first = show("X\n")
    first.view.dispatch({ changes: { from: 0, insert: "EDIT " } })

    first.rerender(
      <SourceMarkdownEditor documentSession={1} content={"EDIT X\n"} onChange={() => {}} />,
    )

    expect(undo(first.view)).toBe(true)
    expect(first.view.state.doc.toString()).toBe("X\n")
  })

  /** The sequence the app actually produces, and the one the first version of
      this guard missed: the edit is autosaved, so the content prop catches up
      with the editor while the document is still the same, and the switch that
      follows carries a prop of exactly equal value. React re-runs an effect on
      a changed dependency, and an equal string is not one - so a guard that
      lives in the text effect has to name the document as a dependency too, or
      it never runs on the only case it was written for. */
  it("leaves nothing to undo when the switch changes no text at all", () => {
    const first = show("X\n")
    first.view.dispatch({ changes: { from: 0, insert: "EDIT " } })
    // Autosave: the prop catches up, same document.
    first.rerender(
      <SourceMarkdownEditor documentSession={1} content={"EDIT X\n"} onChange={() => {}} />,
    )

    // The next document, holding the same text to the character.
    first.rerender(
      <SourceMarkdownEditor documentSession={2} content={"EDIT X\n"} onChange={() => {}} />,
    )

    expect(undo(first.view)).toBe(false)
    expect(first.view.state.doc.toString()).toBe("EDIT X\n")
  })
})

describe("undo after coming back to a tab", () => {
  afterEach(() => { cleanup(); forgetHistories() })

  /** The editor is built afresh each time its tab comes to the front, and the
      history went with the old one: switch away and back, and Cmd-Z had nothing
      to undo. Obsidian keeps it, and so does this now. */
  it("still undoes what was typed before the tab was left", () => {
    const first = render(<SourceMarkdownEditor documentSession={41} content={"note\n"} onChange={() => {}} />)
    const before = EditorView.findFromDOM(first.container.querySelector<HTMLElement>(".cm-editor")!)!
    before.dispatch({ changes: { from: 4, insert: " typed" } })
    first.unmount()

    const back = render(<SourceMarkdownEditor documentSession={41} content={"note typed\n"} onChange={() => {}} />)
    const after = EditorView.findFromDOM(back.container.querySelector<HTMLElement>(".cm-editor")!)!
    undo(after)

    expect(after.state.doc.toString()).toBe("note\n")
  })

  it("starts again when the text changed while the tab was away", () => {
    const first = render(<SourceMarkdownEditor documentSession={42} content={"note\n"} onChange={() => {}} />)
    const before = EditorView.findFromDOM(first.container.querySelector<HTMLElement>(".cm-editor")!)!
    before.dispatch({ changes: { from: 4, insert: " typed" } })
    first.unmount()

    const back = render(<SourceMarkdownEditor documentSession={42} content={"changed on disk\n"} onChange={() => {}} />)
    const after = EditorView.findFromDOM(back.container.querySelector<HTMLElement>(".cm-editor")!)!
    undo(after)

    expect(after.state.doc.toString()).toBe("changed on disk\n")
  })
})
