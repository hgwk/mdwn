// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it } from "vitest"

import { linkTargetAt } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"

/** Links written every way GFM allows: with a title, and through a reference
    defined elsewhere in the document. The caret sits on the last line. */
let view: EditorView | null = null

function show(doc: string) {
  view?.destroy()
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: `${doc}\n\nelsewhere`,
      selection: { anchor: doc.length + 4 },
      extensions: [markdown({ extensions: [GFM] }), livePreview()],
    }),
  })
  // The first parse stops after 20ms, which a busy machine can run past.
  forceParsing(view, view.state.doc.length, 5000)
  return view
}

const line = (editor: EditorView, index = 0) => editor.contentDOM.querySelectorAll(".cm-line")[index]
const links = (editor: EditorView, index = 0) =>
  [...line(editor, index).querySelectorAll(".cm-md-link")].map((link) => [link.textContent, link.getAttribute("title")])

afterEach(() => {
  view?.destroy()
  view = null
})

describe("a link's title", () => {
  it("is hidden with the address, and shown on hover", () => {
    const editor = show('see [docs](https://a.com "The guide") now')

    expect(line(editor).textContent).toBe("see docs now")
    expect(links(editor)).toEqual([["docs", "The guide\nhttps://a.com"]])
  })

  it("leaves a title that runs onto another line as written", () => {
    const doc = '[docs](https://a.com "The\nguide")'
    const editor = show(doc)

    expect(line(editor).textContent).toContain('"The')
    expect(editor.state.doc.toString()).toContain(doc)
  })
})

describe("a link through a reference", () => {
  it.each([
    ["full", "see [the docs][Ref] now", "see the docs now", "the docs"],
    ["collapsed", "see [ref][] now", "see ref now", "ref"],
    ["shortcut", "see [ref] now", "see ref now", "ref"],
  ])("is drawn by its text when %s", (_kind, text, drawn, label) => {
    const editor = show(`${text}\n\n[ref]: https://a.com`)

    expect(line(editor).textContent).toBe(drawn)
    expect(links(editor)).toEqual([[label, "https://a.com"]])
  })

  it("keeps its brackets when nothing defines it", () => {
    const editor = show("[text][nope] and [nope][] and [nope]\n\n```\n[nope]: https://a.com\n```")

    expect(line(editor).textContent).toBe("[text][nope] and [nope][] and [nope]")
    expect(links(editor)).toEqual([])
  })

  it("becomes a link as its definition is typed, and stops as it is removed", () => {
    const editor = show("see [ref]\n\n[ref]: ")
    const end = editor.state.doc.toString().indexOf("[ref]: ") + 7
    expect(links(editor)).toEqual([])

    editor.dispatch({ changes: { from: end, insert: "x" } })
    expect(links(editor)).toEqual([["ref", "x"]])

    editor.dispatch({ changes: { from: end - 7, to: end + 1 } })
    expect(links(editor)).toEqual([])
  })

  it("uses the first definition of a label", () => {
    expect(links(show("[ref]\n\n[ref]: https://first.com\n[REF]: https://second.com"))).toEqual([["ref", "https://first.com"]])
  })

  it("draws a picture from its definition", () => {
    const editor = show("![a dot][dot]\n\n[dot]: https://a.com/dot.png")

    expect(line(editor).querySelector<HTMLImageElement>("img.cm-md-image")?.src).toBe("https://a.com/dot.png")
  })

  it("leaves a picture nothing defines as written", () => {
    expect(line(show("![alt][nope] and ![nope]")).textContent).toBe("![alt][nope] and ![nope]")
  })

  /** A line break cannot be drawn over by the plugin: trying to threw, which
      took the whole preview away. */
  it("leaves a picture whose description runs over two lines as written", () => {
    const editor = show("![a\ndot](https://a.com/dot.png)\n\n**after**")

    expect(line(editor).textContent).toBe("![a")
    expect(line(editor, 3).textContent).toBe("after")
  })

  it("leaves the definition itself as written", () => {
    expect(line(show('[ref]: https://a.com "T"')).textContent).toBe('[ref]: https://a.com "T"')
  })
})

describe("the address a link is followed to", () => {
  const at = (doc: string) => linkTargetAt(show(doc).state, 1)

  it("comes from the definition of a reference", () => {
    expect(at("[text][ref]\n\n[ref]: <my notes.md>")).toBe("my notes.md")
    expect(at("[ref]\n\n[ref]: a.md")).toBe("a.md")
    expect(at("[ref]")).toBeNull()
  })

  it("is the same from an autolink's bracket as from its address", () => {
    expect(linkTargetAt(show("<https://a.com>").state, 0)).toBe("https://a.com")
  })

  it("does not hold the angle brackets an address with spaces is written in", () => {
    expect(at("[a](<my notes.md>)")).toBe("my notes.md")
  })

  it("adds the scheme GFM lets a bare address go without", () => {
    expect(at("www.example.com")).toBe("http://www.example.com")
    expect(at("someone@example.com")).toBe("mailto:someone@example.com")
    expect(at("https://example.com/@me")).toBe("https://example.com/@me")
  })
})
