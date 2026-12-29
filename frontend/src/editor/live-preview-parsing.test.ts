// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing, syntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, expect, it } from "vitest"

import { headingFolding } from "@/editor/heading-fold"
import { liveInlineHtml } from "@/editor/inline-html"
import { livePreview } from "@/editor/live-preview"
import { liveTags } from "@/editor/tags"

let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
})

/** A long document is parsed a piece at a time, and the reader can be looking
    at a part before the parser reaches it. When it does, nothing was typed and
    nothing scrolled, so only the new tree says there is something to draw. */
it("draws what the parser reaches after the text is already on screen", () => {
  const opening = "word ".repeat(1000)
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: `${opening}\n\n# Late **bold**\n\n\`==code==\` and \`#code\`\n\nend`,
      extensions: [markdown({ extensions: [GFM] }), livePreview(), headingFolding, liveInlineHtml, liveTags],
    }),
  })
  // The premise: the first parse stopped short of the heading.
  expect(syntaxTree(view.state).length).toBeLessThan(view.state.doc.length)
  expect(view.contentDOM.querySelector(".cm-md-strong")).toBeNull()

  forceParsing(view, view.state.doc.length, 5000)

  expect(view.contentDOM.querySelector(".cm-md-strong")?.textContent).toBe("bold")
  expect(view.contentDOM.querySelector(".cm-md-fold")).not.toBeNull()
  expect(view.contentDOM.querySelector(".cm-md-html-mark")).toBeNull()
  expect(view.contentDOM.querySelector(".cm-md-tag")).toBeNull()
})
