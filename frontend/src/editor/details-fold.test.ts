// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { foldedRanges, foldEffect, forceParsing } from "@codemirror/language"
import { openSearchPanel, search, SearchQuery, findNext, setSearchQuery } from "@codemirror/search"
import { EditorState } from "@codemirror/state"
import { EditorView, runScopeHandlers } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { detailsRange } from "@/editor/details-fold"
import { drawnBlockArrows } from "@/editor/drawn-block-arrows"
import { headingFolding } from "@/editor/heading-fold"
import { liveHtmlBlocks } from "@/editor/html-blocks"
import { livePreview } from "@/editor/live-preview"
import { liveTables } from "@/editor/live-preview-tables"
import { markdownSyntax } from "@/editor/markdown-syntax"
import { foldWhatIsWrittenFolded } from "@/editor/written-folded"

let view: EditorView
afterEach(() => { view?.destroy(); document.body.replaceChildren() })

const stateOf = (doc: string) => EditorState.create({
  doc, extensions: [markdown({ extensions: markdownSyntax }), livePreview(), liveTables(), headingFolding, liveHtmlBlocks, drawnBlockArrows, search()],
})
function open(doc: string) {
  view = new EditorView({ parent: document.body, state: stateOf(doc) })
  forceParsing(view, doc.length, 5000)
  foldWhatIsWrittenFolded(view)
  return view
}
const folds = () => {
  const found: string[] = []
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => { found.push(view.state.sliceDoc(from, to)) })
  return found
}
const text = () => view.contentDOM.textContent ?? ""
const press = (element: Element) => element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))

const body = "\n\nHidden **words** here\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n</details>"
const doc = `Intro\n\n<details>\n<summary>More <b>here</b></summary>${body}\n\nAfter\n`

describe("a disclosure", () => {
  it("opens closed under its summary, and holds its text as written", () => {
    open(doc)
    expect(folds()).toEqual([body])
    expect(text()).toContain("More here")
    expect(text()).not.toContain("Hidden")
    expect(text()).not.toContain("</details>")
    expect(text()).toContain("After")
    expect(view.state.doc.toString()).toBe(doc)
  })

  it("opens open when it is written open", () => {
    open(doc.replace("<details>", "<details open>"))
    expect(folds()).toEqual([])
    expect(text()).toContain("Hidden words here")
  })

  it("opens and closes by its chevron, the caret staying where it was", () => {
    open(doc)
    press(view.contentDOM.querySelector(".cm-md-html .cm-md-fold")!)
    expect(folds()).toEqual([])
    expect(view.state.selection.main.head).toBe(0)
    expect(text()).toContain("Hidden words here")
    press(view.contentDOM.querySelector(".cm-md-html .cm-md-fold")!)
    expect(folds()).toEqual([body])
  })

  it("does not hide the caret when it closes over it", () => {
    open(doc.replace("<details>", "<details open>"))
    view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf("words") } })
    press(view.contentDOM.querySelector(".cm-md-html .cm-md-fold")!)
    expect(folds()).toHaveLength(1)
    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toContain("<summary>")
  })

  it("opens for a caret put in it, as the outline and a search result put one", () => {
    open(doc)
    view.dispatch({ selection: { anchor: doc.indexOf("Hidden") } })
    expect(folds()).toEqual([])
  })

  it("shows its Markdown, still closed, while the caret is on its summary", () => {
    open(doc)
    view.dispatch({ selection: { anchor: doc.indexOf("More") }, userEvent: "select" })
    expect(text()).toContain("<summary>More")
    expect(text()).not.toContain("Hidden")
    expect(view.contentDOM.querySelector(".cm-md-fold-closed")).not.toBeNull()
  })

  it("closes one within another, each on its own", () => {
    const inner = "<details>\n<summary>Inner</summary>\n\nDeep\n\n</details>"
    open(`x\n\n<details>\n<summary>Outer</summary>\n\n${inner}\n\n</details>\n\nend\n`)
    expect(folds()).toHaveLength(2)
    expect(text()).not.toContain("Inner")
    press(view.contentDOM.querySelector(".cm-md-html .cm-md-fold")!)
    expect(text()).toContain("Inner")
    expect(text()).not.toContain("Deep")
  })

  it.each([
    ["one never closed", "<details>\n<summary>A</summary>\n\ntext\n"],
    ["one in a fence", "```html\n<details>\n<summary>A</summary>\n\ntext\n\n</details>\n```\n"],
    ["one without a summary", "<details>\n\ntext\n\n</details>\n"],
  ])("leaves %s open", (_, written) => {
    open(`x\n\n${written}`)
    expect(folds()).toEqual([])
  })

  it("opens closed beside a callout written closed, whichever comes first", () => {
    const callout = "> [!NOTE]- Title\n> body"
    const details = "<details>\n<summary>A</summary>\n\ntext\n\n</details>"
    for (const written of [`${details}\n\n${callout}\n`, `${callout}\n\n${details}\n`]) {
      open(`x\n\n${written}`)
      expect(folds()).toHaveLength(2)
      view.destroy()
    }
  })

  it("follows its text as it is written and unwritten", () => {
    open("x\n\n<details>\n<summary>A</summary>\n\ntext\n\n</detail>\n")
    const end = view.state.doc.toString().indexOf("</detail>") + "</detail".length
    expect(detailsRange(view.state, 3)).toBeNull()
    view.dispatch({ changes: { from: end, insert: "s" } })
    expect(detailsRange(view.state, 3)?.to).toBe(end + 2)
    view.dispatch({ changes: { from: 0, insert: "more " } })
    expect(detailsRange(view.state, 8)?.to).toBe(end + 7)
    view.dispatch({ changes: { from: end + 5, to: end + 6 } })
    expect(detailsRange(view.state, 8)).toBeNull()
  })

  it("is not ended by a tag in its code", () => {
    const written = "<details>\n<summary>A</summary>\n\n```html\n</details>\n```\n\nand `</details>`\n\n</details>"
    expect(detailsRange(stateOf(written), 0)?.to).toBe(written.length)
  })
})

it("goes up to the summary of a closed one, not into what it hides", () => {
  open(doc)
  view.dispatch({ selection: { anchor: doc.indexOf("</details>") + "</details>".length + 1 } })
  runScopeHandlers(view, new KeyboardEvent("keydown", { key: "ArrowUp" }), "editor")
  expect(folds()).toHaveLength(1)
  expect(view.state.doc.lineAt(view.state.selection.main.head).text).toContain("<summary>")
})

it("opens a folded section for a match that ends it", () => {
  const written = "# One\n\ntext and the last\n\n# Two\n"
  open(written)
  view.focus()
  const from = "# One".length, to = written.indexOf("\n\n# Two")
  view.dispatch({ effects: foldEffect.of({ from, to }) })
  expect(folds()).toHaveLength(1)
  openSearchPanel(view)
  view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "last" })) })
  findNext(view)
  expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe("last")
  expect(folds()).toEqual([])
})
