// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { insertCallout, insertTable } from "@/editor/insert-blocks"

function editor(doc: string, at = doc.length) {
  return new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: at } }) })
}

describe("inserting a block", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("puts a table after a line with text, the caret in its first cell", () => {
    const view = editor("Intro")
    insertTable(view)

    expect(view.state.doc.toString()).toBe("Intro\n\n|  |  |\n| --- | --- |\n|  |  |")
    expect(view.state.selection.main.head).toBe("Intro\n\n| ".length)
  })

  it("puts a callout in place of an empty line, the caret on its title", () => {
    const view = editor("Intro\n\n", 7)
    insertCallout(view)

    expect(view.state.doc.toString()).toBe("Intro\n\n> [!NOTE] \n> ")
    expect(view.state.selection.main.head).toBe("Intro\n\n> [!NOTE] ".length)
  })
})
