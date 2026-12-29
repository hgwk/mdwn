// @vitest-environment jsdom
import { redo, undo } from "@codemirror/commands"
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { textBeforeOutsideChanges } from "@/editor/outside-changes"
import { loadOutsideMarking } from "@/editor/outside-text"
import { forgetHistories } from "@/lib/editor-history"
import { forgetEditorPositions } from "@/lib/editor-position"

const text = "# Plan\n\nFirst.\n\nSecond.\n\nThird.\n"

/** An editor whose edits are saved at once, as they are a second after typing. */
function show(content: string, session = 1) {
  let saved = content
  const element = (next: string) => <SourceMarkdownEditor documentSession={session} content={next} onChange={(typed) => { saved = typed }} />
  const result = render(element(content))
  const view = EditorView.findFromDOM(result.container.querySelector<HTMLElement>(".cm-editor")!)!
  const now = () => view.state.doc.toString()
  const disk = (next: string) => result.rerender(element(next))
  return {
    view, now, disk, unmount: result.unmount,
    type: (from: string, to: string) => {
      const at = now().indexOf(from)
      view.dispatch({ changes: { from: at, to: at + from.length, insert: to }, userEvent: "input" })
      disk(saved)
    },
    agent: (from: string, to: string) => disk(now().replace(from, to)),
  }
}

describe("undo while an agent edits the same document", () => {
  beforeAll(loadOutsideMarking)
  beforeEach(() => { forgetHistories(); forgetEditorPositions() })
  afterEach(cleanup)

  it("takes back the reader's edit and leaves the agent's", () => {
    const { view, type, agent, now } = show(text)
    type("Second.", "Second, by me.")
    agent("First.", "First, by the agent.\n\nAnd more.")
    agent("Third.", "Third, by the agent.")
    const both = now()

    undo(view)
    expect(now()).toBe("# Plan\n\nFirst, by the agent.\n\nAnd more.\n\nSecond.\n\nThird, by the agent.\n")
    redo(view)
    expect(now()).toBe(both)
  })

  it("does so for an edit in the same paragraph", () => {
    const { view, type, agent, now } = show("One two three four.\n")
    type("two", "2")
    agent("four", "4")
    undo(view)
    expect(now()).toBe("One two three 4.\n")
  })

  it("does so after the tab was away while the agent edited", () => {
    const first = show(text)
    first.type("Second.", "Mine.")
    const left = first.now()
    first.unmount()
    const back = show(left)
    back.agent("First.", "Theirs.")
    undo(back.view)
    expect(back.now()).toBe(text.replace("First.", "Theirs."))
  })

  it("can still show the reader's words when the agent wrote back a text without them", () => {
    const { view, type, disk, now } = show(text)
    type("Second.", "Second.\n\nA thought just written.")
    const mine = now()
    disk(text.replace("First.", "First, by the agent."))
    expect(now()).not.toContain("A thought")
    expect(textBeforeOutsideChanges(view.state)).toBe(mine)
  })

  it("starts again when the agent changed what the reader had written", () => {
    const { view, type, agent, now } = show(text)
    type("Second.", "Mine.")
    agent("Mine.", "Theirs.")
    expect(undo(view)).toBe(false)
    expect(now()).toBe(text.replace("Second.", "Theirs."))
  })

  it("starts again when that was in a tab since left", () => {
    const first = show(text)
    first.type("Second.\n\n", "")
    const left = first.now()
    first.unmount()
    const back = show(left)
    back.disk(text)
    expect(undo(back.view)).toBe(false)
    expect(back.now()).toBe(text)
  })
})
