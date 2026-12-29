// @vitest-environment jsdom
import { ensureSyntaxTree, foldedRanges } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { foldWhatIsWrittenFolded } from "@/editor/written-folded"
import { toggleSectionAt } from "@/editor/heading-fold"
import { markdownWriting } from "@/editor/markdown-writing"

const doc = "# One\n\nbody\n\n# Two\n\nmore\n"

function editor() {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: markdownWriting() }) })
  ensureSyntaxTree(view.state, doc.length)
  return view
}

const folds = (view: EditorView) => {
  const ranges: string[] = []
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => { ranges.push(`${from}-${to}`) })
  return ranges
}

describe("folding a heading's section", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("folds the section under the heading and unfolds it again, leaving the text alone", () => {
    const view = editor()

    toggleSectionAt(view, 2)
    expect(folds(view)).toEqual(["5-11"])
    expect(view.dom.querySelector(".cm-md-fold-closed")).not.toBeNull()

    toggleSectionAt(view, 0)
    expect(folds(view)).toEqual([])
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("keeps the line it folds and unfolds in view", () => {
    const view = editor()
    const shown: unknown[] = []
    view.dispatch = new Proxy(view.dispatch, { apply: (dispatch, self, [spec]) => {
      for (const { value } of spec.effects) if (value.range) shown.push(value.range.from)
      return Reflect.apply(dispatch, self, [spec])
    } })

    toggleSectionAt(view, 2)
    toggleSectionAt(view, 2)
    expect(shown).toEqual([0, 0])
  })

  it("does nothing on a line with no section under it", () => {
    const view = editor()

    toggleSectionAt(view, doc.indexOf("body"))

    expect(folds(view)).toEqual([])
  })

  it("folds a callout to its title, and opens one written with \"-\" folded", () => {
    const doc = "> [!NOTE]- Closed\n> hidden body\n\n> [!TIP] Open\n> shown body\n\nend\n"
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: markdownWriting() }) })
    ensureSyntaxTree(view.state, doc.length)

    foldWhatIsWrittenFolded(view)
    expect(folds(view)).toEqual([`${doc.indexOf("\n")}-${doc.indexOf("hidden body") + "hidden body".length}`])
    toggleSectionAt(view, doc.indexOf("Open"))
    expect(folds(view)).toHaveLength(2)
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("leaves a callout inside fenced code unfolded, and never folds over the caret", () => {
    const doc = "```markdown\n> [!TIP]- Example\n> body\n```\n\n> [!NOTE]- Here\n> caret in this\n\nend\n"
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: doc.indexOf("caret in") }, extensions: markdownWriting() }) })
    ensureSyntaxTree(view.state, doc.length)

    foldWhatIsWrittenFolded(view)

    expect(folds(view)).toEqual([])
  })
})
