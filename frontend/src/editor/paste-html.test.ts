// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { loadPasteConversion } from "@/editor/paste-html"

function editor(doc: string, at = doc.length) {
  return new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: at }, extensions: markdownWriting() }) })
}

function paste(view: EditorView, html: string, plain = "plain words") {
  const event = new Event("paste", { bubbles: true, cancelable: true })
  const data: Record<string, string> = { "text/html": html, "text/plain": plain }
  Object.defineProperty(event, "clipboardData", { value: { files: [], types: Object.keys(data), getData: (type: string) => data[type] ?? "" } })
  view.contentDOM.dispatchEvent(event)
}

/** Ahead of the rest, while the code that converts has not been loaded. */
describe("a paste before the conversion has loaded", () => {
  it("arrives when it has, in order, and what holds no formatting as its words", async () => {
    const view = editor("Note: ")
    paste(view, "<p><b>bold</b></p>")
    paste(view, "<span>two</span>", " two\r\nlines")
    expect(view.state.doc.toString()).toBe("Note: ")
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Note: **bold** two\nlines"))
  })
})

describe("pasting formatted text", () => {
  beforeAll(loadPasteConversion)
  afterEach(() => { document.body.innerHTML = "" })

  it("arrives as Markdown", () => {
    const view = editor("Note: ")
    paste(view, "<p><b>bold</b> words</p>")
    expect(view.state.doc.toString()).toBe("Note: **bold** words")
  })

  it("stays plain inside a code block", () => {
    const view = editor("```\n\n```\n", 4)
    paste(view, "<p><b>bold</b> words</p>")
    expect(view.state.doc.toString()).toBe("```\nplain words\n```\n")
  })

  it("takes the Markdown beside MDWN's own formatted copy", () => {
    const view = editor("")
    paste(view, '<meta name="mdwn-formatted-copy"><ul><li>task</li></ul>', "- [ ] task")
    expect(view.state.doc.toString()).toBe("- [ ] task")
  })
})
