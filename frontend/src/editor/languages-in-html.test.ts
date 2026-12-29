// @vitest-environment jsdom
import { forceParsing, syntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { classHighlighter, highlightTree } from "@lezer/highlight"
import { afterEach, describe, expect, it, vi } from "vitest"

import { javascriptLanguage } from "@/editor/languages-in-html"
import { writtenMarkdown } from "@/editor/markdown-language"

let view: EditorView
afterEach(() => view.destroy())

/** What is coloured, as the reader sees it. */
const coloured = () => {
  const found: string[] = []
  highlightTree(syntaxTree(view.state), classHighlighter, (from, to, name) => found.push(`${view.state.sliceDoc(from, to)} ${name}`))
  return found
}

describe("the languages inside HTML", () => {
  it.each([
    ["a script", "<script>\nconst answer = 42\n</script>", "const tok-keyword"],
    ["a style sheet", "<style>\np { color: red }\n</style>", "color tok-propertyName"],
    ["a style attribute", "<p style=\"color: red\">\nred\n</p>", "color tok-propertyName"],
    ["JSON", "<script type=\"application/json\">\n{ \"a\": [1] }\n</script>", "1 tok-number"],
  ])("are read once loaded: %s", async (_what, html, colour) => {
    view = new EditorView({ parent: document.body, state: EditorState.create({ doc: `# Title\n\n${html}\n\nAfter **it**\n`, extensions: writtenMarkdown }) })
    await vi.waitFor(() => {
      forceParsing(view, view.state.doc.length, 200)
      expect(coloured()).toContain(colour)
    }, 3000)
    expect(coloured()).toContain("it tok-strong")
  })

  it("are the ones the Markdown language was built with", () => {
    const read = vi.spyOn(javascriptLanguage.parser, "createParse")
    view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "<script>\nlet a\n</script>\n", extensions: writtenMarkdown }) })
    forceParsing(view, view.state.doc.length, 200)
    expect(read).toHaveBeenCalled()
  })
})
