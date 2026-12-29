// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it, vi } from "vitest"

const opened = vi.hoisted(() => vi.fn())
vi.mock("../../wailsjs/runtime/runtime", () => ({ BrowserOpenURL: opened }))

import { liveFootnotes } from "@/editor/footnotes"
import { followLinks } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"
import { liveMath } from "@/editor/math"
import { cellsOf, liveTables } from "@/editor/live-preview-tables"

let view: EditorView | null = null
afterEach(() => {
  vi.restoreAllMocks()
  view?.destroy()
  view = null
})

const doc = "intro\n\n| Name | Count |\n| :--- | ---: |\n| a \\| b | 2 |\n\nend\n"

function show(caret: number) {
  const state = EditorState.create({ doc, selection: { anchor: caret }, extensions: [markdown({ extensions: [GFM] }), liveTables()] })
  view = new EditorView({ parent: document.body, state })
  forceParsing(view, state.doc.length, 5000)
  return view
}

describe("a table in the live preview", () => {
  it("is drawn as a table while the caret is elsewhere", () => {
    const editor = show(0)
    const table = editor.contentDOM.querySelector("table.cm-md-table")!

    expect([...table.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual(["Name", "Count"])
    expect([...table.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual(["a | b", "2"])
    expect((table.querySelectorAll("td")[1] as HTMLElement).style.textAlign).toBe("right")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("keeps room for the cells that hold sentences", () => {
    const text = `| a | b |\n| - | - |\n| short | ${"words ".repeat(8)}|\n\nend`
    view = new EditorView({ parent: document.body, state: EditorState.create({ doc: text, selection: { anchor: text.length }, extensions: [markdown({ extensions: [GFM] }), liveTables()] }) })
    forceParsing(view, text.length, 5000)

    expect([...view.contentDOM.querySelectorAll("td")].map((cell) => cell.classList.contains("cm-md-table-long"))).toEqual([false, true])
  })

  it("shows its Markdown while the caret is in it", () => {
    const editor = show(doc.indexOf("Count"))

    expect(editor.contentDOM.querySelector("table.cm-md-table")).toBeNull()
    expect(editor.contentDOM.textContent).toContain("| Name | Count |")
  })

  it("puts the caret in the table when the drawn table is pressed", () => {
    const editor = show(0)

    editor.contentDOM.querySelector(".cm-md-table-frame")!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))

    expect(editor.state.selection.main.head).toBe(doc.indexOf("| Name"))
    expect(editor.contentDOM.querySelector("table.cm-md-table")).toBeNull()
  })
})

describe("what a table's cells say", () => {
  const cell = (text: string, after = "") => {
    view?.destroy()
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: `intro\n\n| Head |\n| --- |\n| ${text} |\n\n${after}`,
        extensions: [markdown({ extensions: [GFM] }), livePreview(), liveTables(), liveFootnotes, liveMath, followLinks(() => undefined)],
      }),
    })
    // The first parse stops after 20ms, which a busy machine can run past.
    forceParsing(view, view.state.doc.length, 5000)
    return view.contentDOM.querySelector("td")!
  }

  it.each([
    ["**bold**", ".cm-md-strong", "bold"],
    ["*thin*", ".cm-md-emphasis", "thin"],
    ["~~gone~~", ".cm-md-strikethrough", "gone"],
    ["`a \\| b`", ".cm-md-code", "a | b"],
    ["[docs](https://a.com)", ".cm-md-link", "docs"],
    ["https://a.com", ".cm-md-link", "https://a.com"],
    ["<https://a.com>", ".cm-md-link", "https://a.com"],
  ])("draws %s without its marks", (text, selector, drawn) => {
    const td = cell(text)

    expect(td.textContent).toBe(drawn)
    expect(td.querySelector(selector)?.textContent).toBe(drawn)
  })

  it("draws marks inside marks, and the text around them", () => {
    const td = cell("a **b *c*** \\*d\\* <q>e</q>")

    expect(td.textContent).toBe("a b c *d* <q>e</q>")
    expect(td.querySelector(".cm-md-strong .cm-md-emphasis")?.textContent).toBe("c")
  })

  it("breaks a line at <br>, the only way to write one in a cell", () => {
    const td = cell("one<br>two<br/>three")

    expect(td.querySelectorAll("br")).toHaveLength(2)
    expect(td.textContent).toBe("onetwothree")
  })

  it("draws a picture, and a link through a reference", () => {
    expect(cell("![dot\\|20](https://a.com/dot.png)").querySelector("img")?.style.width).toBe("20px")
    const link = cell("[docs][ref] [none]", "[ref]: https://a.com")
    expect(link.textContent).toBe("docs [none]")
    expect(link.querySelector(".cm-md-link")?.getAttribute("title")).toBe("https://a.com")
  })

  it("follows a pressed link rather than opening the table for editing", () => {
    const link = cell("[docs](https://a.com)").querySelector(".cm-md-link")!

    link.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))

    expect(opened).toHaveBeenCalledWith("https://a.com/")
    expect(view!.contentDOM.querySelector("table.cm-md-table")).not.toBeNull()
  })

  it.each([
    ["==**key** point==", ".cm-md-html-mark", "key point"],
    ["<mark>seen</mark>", ".cm-md-html-mark", "seen"],
    ["<kbd>Cmd</kbd>", ".cm-md-html-kbd", "Cmd"],
    ["<sup>2</sup>", ".cm-md-html-sup", "2"],
  ])("draws %s as the rest of the document does", (text, selector, drawn) => {
    const td = cell(text)

    expect(td.textContent).toBe(drawn)
    expect(td.querySelector(selector)?.textContent).toBe(drawn)
  })

  it.each(["a == b == c", "`==x==`", "\\$5 and $6", "`$x$`", "<q>e</q>", "\\[^1]"])("leaves %s as text", (text) => {
    expect(cell(text).querySelector("[class*=cm-md-html], .cm-md-math, .cm-md-footnote")).toBeNull()
  })

  it("draws an HTML name as its character", () => {
    expect(cell("&copy; &lt;b&gt;").textContent).toBe("© <b>")
  })

  it("draws mathematics, once what draws it has loaded", async () => {
    cell("so $x^2$ \\| y")

    await vi.waitFor(() => expect(view!.contentDOM.querySelector("td .cm-md-math .katex")).not.toBeNull(), { timeout: 5000 })
  })

  it("draws a footnote as its label, and goes to its note when pressed", () => {
    expect(cell("so[^1]: yes").textContent).toBe("so1: yes")
    const mark = cell("so[^1]", "[^1]: a note").querySelector(".cm-md-footnote")!
    expect(mark.textContent).toBe("1")

    mark.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))

    expect(view!.state.selection.main.head).toBe(view!.state.doc.toString().indexOf("[^1]: a note"))
  })

  it("has as many cells in every row as the header, as GFM draws it", () => {
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: "intro\n\n| a | b |\n| - | - |\n| 1 |\n| 1 | 2 | 3 |\n\nend",
        extensions: [markdown({ extensions: [GFM] }), liveTables()],
      }),
    })
    forceParsing(view, view.state.doc.length, 5000)

    expect([...view.contentDOM.querySelectorAll("tbody tr")].map((row) => row.children.length)).toEqual([2, 2])
  })

  /** Redrawing it on every keystroke above loaded its pictures again each time. */
  it("stays the same drawing while the text above it is edited", () => {
    // The parse an edit starts is given 20ms: with the clock stopped it is
    // always done in time, whatever else the machine is doing.
    vi.spyOn(Date, "now").mockReturnValue(0)
    const table = cell("x").closest("table")!

    view!.dispatch({ changes: { from: 0, insert: "more " } })

    expect(view!.contentDOM.querySelector("table")).toBe(table)
    table.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(view!.state.selection.main.head).toBe(view!.state.doc.toString().indexOf("| Head"))
  })
})

describe("a table row's cells", () => {
  it.each([
    ["| a | b |", ["a", "b"]],
    ["a | b", ["a", "b"]],
    ["| a \\| b | c |", ["a | b", "c"]],
    ["| | b |", ["", "b"]],
  ])("reads %s", (line, cells) => {
    expect(cellsOf(line)).toEqual(cells)
  })
})
