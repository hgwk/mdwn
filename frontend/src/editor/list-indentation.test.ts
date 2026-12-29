// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { expect, it } from "vitest"

import { listIndentation } from "@/editor/list-indentation"
import { markdownSyntax } from "@/editor/markdown-syntax"

/** Two spaces of the text's own face are half as wide as a bullet, so a list
    within a list hardly looked like one. */
it("sets the spaces before a nested item in the code's face, and no others", () => {
  const doc = "- one\n  - two\n    - three\n\n  more of one\n\n  ```\n  code\n  ```\n\n    still in it\n\nText\n  hanging\n"
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, extensions: [markdown({ extensions: markdownSyntax }), listIndentation] }),
  })
  forceParsing(view, doc.length, 5000)

  const indents = [...view.contentDOM.querySelectorAll(".cm-md-list-indent")]
  expect(indents.map((indent) => indent.closest(".cm-line")?.textContent)).toEqual(["  - two", "    - three", "  more of one", "    still in it"])
  expect(indents.map((indent) => indent.textContent)).toEqual(["  ", "    ", "  ", "    "])
  expect(view.state.doc.toString()).toBe(doc)
  view.destroy()
})
