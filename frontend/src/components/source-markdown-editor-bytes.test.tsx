// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

/**
 * Bytes the editor must hand back exactly as it was given them.
 *
 * The line endings next door are guarded because they were once rewritten:
 * CodeMirror splits on any of \n, \r\n and \r and rejoins with \n, so a Windows
 * file came back out of the editor with every line ending changed, and the
 * autosave behind it wrote that over a file nobody had typed in. These are the
 * other characters that could be normalised the same way and were never pinned.
 * The backend keeps all of them - its own fidelity tests measure that - so the
 * editor is the half left to check.
 *
 * Asserted on what it hands back after an edit, because that string is the one
 * the autosave writes to disk. Checked by breaking it both ways: dropping a byte
 * from what the editor hands back fails these, and stripping one on the way in
 * does not. The second is not a hole worth closing - the effect that syncs
 * external content sees the difference and puts the byte back, quietly, so a
 * load-time normalisation never reaches disk. The way out is the dangerous
 * direction and it is the one covered.
 *
 * An earlier version of this asserted only that opening reports no edit. That
 * caught nothing at all: both breaks passed it.
 */
describe("bytes that are not line endings", () => {
  afterEach(cleanup)

  const cases: Record<string, string> = {
    "a byte order mark": "\ufeff# Title\n\nbody\n",
    "a NUL inside a line": "# nul\n\nbefore\u0000after\n",
    "no trailing newline": "# Title",
    "trailing spaces": "word   \n",
    "a tab indent": "\tindented\n",
    "Korean and an emoji": "# \ud55c\uae00\n\n\ud83d\udcdd\n",
    "a zero width space": "before\u200bafter\n",
  }

  for (const [name, content] of Object.entries(cases)) {
    it(`hands back ${name} unchanged`, () => {
      const onChange = vi.fn()
      const view = render(
        <SourceMarkdownEditor documentSession={1} content={content} onChange={onChange} />,
      )
      expect(onChange).not.toHaveBeenCalled()

      const editor = editorFrom(view.container)
      editor.dispatch({ changes: { from: editor.state.doc.length, insert: "!" } })

      expect(onChange).toHaveBeenCalledWith(`${content}!`)
    })
  }
})

function editorFrom(container: HTMLElement): EditorView {
  const editorElement = container.querySelector<HTMLElement>(".cm-editor")
  if (!editorElement) throw new Error("CodeMirror did not mount")
  const editor = EditorView.findFromDOM(editorElement)
  if (!editor) throw new Error("CodeMirror view was not found")
  return editor
}
