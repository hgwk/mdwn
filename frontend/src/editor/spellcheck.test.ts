// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { storeSpellcheck } from "@/editor/spellcheck"

describe("spelling", () => {
  afterEach(() => { storeSpellcheck(false); document.body.innerHTML = "" })

  it("is not checked until the reader asks, and then is, in an editor already open", () => {
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "teh", extensions: markdownWriting() }) })
    expect(view.contentDOM.getAttribute("spellcheck")).toBe("false")

    storeSpellcheck(true)

    expect(view.contentDOM.getAttribute("spellcheck")).toBe("true")
    expect(view.contentDOM.getAttribute("autocorrect")).toBe("off")
  })
})
