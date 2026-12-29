// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { expect, it } from "vitest"

import { insertCodeBlock, insertMathBlock, insertTable } from "@/editor/insert-blocks"
import { markdownWriting } from "@/editor/markdown-writing"
import { nextTableCell } from "@/editor/table-cells"

/** A line break is one position in CodeMirror and two characters in CRLF. */
function after(doc: string, command: (view: EditorView) => boolean) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: { anchor: doc.replace(/\r\n/g, "\n").trimEnd().length }, extensions: [markdownWriting(), EditorState.lineSeparator.of("\r\n")] }),
  })
  ensureSyntaxTree(view.state, view.state.doc.length)
  command(view)
  const text = view.state.doc.toString()
  const { head } = view.state.selection.main
  view.destroy()
  return `${text.slice(0, head)}¦${text.slice(head)}`
}

it("puts the caret where typing begins in a CRLF document", () => {
  expect(after("a", insertTable)).toBe("a\n\n| ¦ |  |\n| --- | --- |\n|  |  |")
  expect(after("a", insertCodeBlock)).toBe("a\n\n```¦\n\n```")
  expect(after("a", insertMathBlock)).toBe("a\n\n$$\n¦\n$$")
  expect(after("| a |\r\n| --- |\r\n| 1 |", nextTableCell)).toBe("| a |\n| --- |\n| 1 |\n| ¦ |")
})
