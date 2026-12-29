// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { foldable, forceParsing, syntaxHighlighting } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it } from "vitest"

import { foldWhatIsWrittenFolded } from "@/editor/written-folded"
import { headingFolding } from "@/editor/heading-fold"
import { livePreview } from "@/editor/live-preview"
import { liveTables } from "@/editor/live-preview-tables"
import { inkHighlightStyle, sourceTheme } from "@/editor/source-theme"

/** Blocks inside blocks: tables in lists and quotes, and quotes in quotes. */
let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
})

function show(doc: string, caret = doc.length) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc, selection: { anchor: caret },
      extensions: [markdown({ extensions: [GFM] }), livePreview(), liveTables(), headingFolding, syntaxHighlighting(inkHighlightStyle), sourceTheme],
    }),
  })
  // The first parse stops after 20ms, which a busy machine can run past.
  forceParsing(view, doc.length, 5000)
  return view
}

const tables = (editor: EditorView) =>
  [...editor.contentDOM.querySelectorAll("table")].map((table) => [...table.querySelectorAll("tr")].map((row) => [...row.children].map((cell) => cell.textContent)))
const lines = (editor: EditorView) => [...editor.contentDOM.querySelectorAll<HTMLElement>(".cm-line")]
const depth = (element: HTMLElement) => element.style.getPropertyValue("--quote-depth")

const inList = "- item\n\n  | a | b |\n  | - | - |\n  | 1 | **2** |\n- next\n\nend"
const inQuote = "> before\n>\n> | a | b |\n> | - | - |\n> | 1 | **2** |\n>\n> after\n\nend"
const drawn = [[["a", "b"], ["1", "2"]]]

describe("a table inside another block", () => {
  it.each([
    ["a list item", inList],
    ["a quote", inQuote],
    ["a quote in a list", "1. x\n\n   > | a | b |\n   > | - | - |\n   > | 1 | 2 |\n\nend"],
    ["a list in a quote", "> - x\n>\n>   | a | b |\n>   | - | - |\n>   | 1 | 2 |\n\nend"],
  ])("is drawn in %s", (_where, doc) => {
    const editor = show(doc)

    expect(tables(editor)).toEqual(drawn)
    expect(editor.contentDOM.textContent).not.toContain("|")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("leaves no empty line where its text begins, and keeps the lines around it", () => {
    expect(lines(show(inQuote)).map((line) => line.textContent)).toEqual(["before", "", "", "after", "", "end"])
  })

  it.each([["a list item", inList], ["a quote", inQuote]])("shows its Markdown with the caret in it, in %s", (_where, doc) => {
    const editor = show(doc, doc.indexOf("1 |"))

    expect(tables(editor)).toEqual([])
    expect(editor.contentDOM.textContent).toContain("| 1 | ")
  })

  it("shows its Markdown with the caret before the quote mark of its first line", () => {
    expect(tables(show(inQuote, inQuote.indexOf("> | a")))).toEqual([])
  })

  it("puts the caret at the table when pressed, past the quote's mark", () => {
    const editor = show(inQuote)

    editor.contentDOM.querySelector("td")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))

    expect(editor.state.selection.main.head).toBe(inQuote.indexOf("| a"))
  })

  it("keeps the quote's bar beside it, and a list's indent before it", () => {
    expect(show(inQuote).contentDOM.querySelector("table")!.closest(".cm-md-quote")).not.toBeNull()
    view!.destroy()
    expect(show(inList).contentDOM.querySelector(".cm-md-table-inset")?.textContent).toBe("  ")
    expect(view!.contentDOM.querySelector("table")!.closest(".cm-md-quote")).toBeNull()
  })

  it("keeps a callout's bar in the callout's ink", () => {
    const editor = show("> [!WARNING]\n> | a |\n> | - |\n> | 1 |\n\nend")

    expect(editor.contentDOM.querySelector("table")!.closest(".cm-md-callout-warning")).not.toBeNull()
  })

  /** Its bullet stands on the same line, and drawing over it would lose it. */
  it("stays as written when it starts on the item's own line", () => {
    const editor = show("- | a |\n  | - |\n  | 1 |\n\nend")

    expect(tables(editor)).toEqual([])
    expect(editor.contentDOM.textContent).toContain("| a |")
  })
})

describe("a quote inside a quote", () => {
  it("is drawn with a bar for each one it is in", () => {
    const editor = show("> one\n> > two\n> > > three\n\n> again\n\nend")

    const quoted = lines(editor).filter((line) => line.classList.contains("cm-md-quote"))
    expect(quoted.map((line) => [line.textContent, depth(line)])).toEqual([["one", ""], ["two", "2"], ["three", "3"], ["again", ""]])
  })

  it("counts the quotes, not the lists between them", () => {
    const editor = show("> - one\n>   > two\n\nend")

    expect(lines(editor).slice(0, 2).map(depth)).toEqual(["", "2"])
  })

  it("draws its bars beside a table in it", () => {
    const editor = show("> > | a |\n> > | - |\n> > | 1 |\n\nend")

    expect(depth(editor.contentDOM.querySelector("table")!.closest<HTMLElement>(".cm-md-quote")!)).toBe("2")
  })
})

describe("code in a quote", () => {
  it.each([
    ["a quote", "> ```sh\n> npm i\n>   npm t\n> ```\n\nend", ["```sh", "npm i", "  npm t", "```"]],
    ["a quote in a quote", "> > ```\n> > a\n> > ```\n\nend", ["```", "a", "```"]],
    ["a quote, by its indent", ">     a\n>     b\n\nend", ["    a", "    b"]],
  ])("shows no quote mark in %s", (_where, doc, shown) => {
    const editor = show(doc)

    expect(lines(editor).slice(0, shown.length).map((line) => line.textContent)).toEqual(shown)
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("shows the mark on the caret's line, and only there", () => {
    const doc = "> ```\n> a\n> b\n> ```\n\nend"

    expect(lines(show(doc, doc.indexOf("a"))).slice(0, 4).map((line) => line.textContent)).toEqual(["```", "> a", "b", "```"])
  })
})

describe("a callout inside a quote", () => {
  const doc = "> plain\n> > [!WARNING]- Careful\n> > body\n>\n> after\n\nend"

  it("is drawn as a callout, with its own bar in its ink", () => {
    const [plain, title, body] = lines(show(doc))

    expect(title.textContent).toBe("Warning Careful")
    expect(title.querySelector(".cm-md-callout-label-warning")).not.toBeNull()
    expect(body.style.backgroundImage).toContain("var(--destructive)")
    expect(plain.style.backgroundImage).toBe("")
  })

  it("keeps the ink of the callout it is in on the outer bar", () => {
    const [outer, inner] = lines(show("> [!WARNING]\n> > [!TIP]\n> > body\n\nend"))

    expect([outer, inner].map((line) => line.classList.contains("cm-md-callout-warning"))).toEqual([true, true])
    expect(inner.textContent).toBe("Tip")
    expect(inner.style.backgroundImage).toContain("var(--link)")
  })

  it("folds to its title, leaving the quote around it", () => {
    const editor = show(doc)
    const line = editor.state.doc.line(2)

    expect(foldable(editor.state, line.from, line.to)).toEqual({ from: line.to, to: editor.state.doc.line(3).to })
    expect([...editor.contentDOM.querySelectorAll(".cm-md-fold")]).toHaveLength(1)
    foldWhatIsWrittenFolded(editor)
    expect(editor.contentDOM.textContent).not.toContain("body")
    expect(editor.contentDOM.textContent).toContain("after")
  })
})

describe("words in brackets that no reference defines", () => {
  const underlined = (editor: EditorView, text: string) => {
    const walker = document.createTreeWalker(editor.contentDOM, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent!.includes(text)) continue
      for (let node = walker.currentNode.parentElement!; !node.classList.contains("cm-line"); node = node.parentElement!) {
        if (getComputedStyle(node).textDecoration.includes("underline")) return true
      }
      return false
    }
    throw new Error(`${text} is not shown`)
  }

  it.each([["off the caret's line", 100], ["on it", 0]])("are not underlined as a link %s", (_where, caret) => {
    const doc = "[nope] and [text][none] and ![pic][none] and [real](https://a.com) end\n\nlast"
    const editor = show(doc, Math.min(caret, doc.length))

    expect(["nope", "text", "pic"].map((word) => underlined(editor, word))).toEqual([false, false, false])
    expect(underlined(editor, "real")).toBe(true)
  })
})

it("sets a quote in a list in as far as the item it is in", () => {
  const editor = show("- item\n  > one\n  > two\n\n> alone\n\n- > on the mark\n\nend")
  const quotes = [...editor.contentDOM.querySelectorAll<HTMLElement>(".cm-md-quote")]

  expect(quotes.map((line) => line.style.getPropertyValue("--quote-lead"))).toEqual(["2", "2", "", ""])
})
