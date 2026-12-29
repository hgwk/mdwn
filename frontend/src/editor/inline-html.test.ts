// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

const opened = vi.hoisted(() => vi.fn())
vi.mock("../../wailsjs/runtime/runtime", () => ({ BrowserOpenURL: opened }))

import { liveInlineHtml } from "@/editor/inline-html"
import { followLinks } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"
import { liveTables } from "@/editor/live-preview-tables"
import { markdownSyntax } from "@/editor/markdown-syntax"

let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
  document.body.replaceChildren()
})

function show(line: string, caret?: number) {
  const doc = `${line}\n\nelsewhere\n`
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc, selection: { anchor: caret ?? doc.length },
      extensions: [markdown({ extensions: markdownSyntax }), livePreview(), liveInlineHtml, liveTables(), followLinks(() => undefined)],
    }),
  })
  forceParsing(view, doc.length, 5000)
  expect(view.state.doc.toString()).toBe(doc)
  return view.contentDOM
}
const first = (content: HTMLElement) => content.querySelector(".cm-line")!

describe("HTML in a sentence", () => {
  it.each([
    ["<b>bold</b>", "cm-md-strong"], ["<strong>bold</strong>", "cm-md-strong"],
    ["<i>slant</i>", "cm-md-emphasis"], ["<em>slant</em>", "cm-md-emphasis"],
    ["<code>npm i</code>", "cm-md-code"], ["<del>gone</del>", "cm-md-strikethrough"],
  ])("draws %s as it means", (html, className) => {
    const content = show(`a ${html} z`)

    expect(first(content).textContent).toBe(`a ${html.replace(/<[^>]*>/g, "")} z`)
    expect(content.querySelector(`.${className}`)?.textContent).toBe(html.replace(/<[^>]*>/g, ""))
  })

  it("draws one inside another", () => {
    const content = show("<sub><b>Note</b> and <kbd>K</kbd></sub> end")

    expect(first(content).textContent).toBe("Note and K end")
    expect(content.querySelector(".cm-md-html-sub .cm-md-strong, .cm-md-strong .cm-md-html-sub")).not.toBeNull()
  })

  it("draws a link that is followed when pressed", () => {
    const content = show('see <a href="https://example.com/a?b=1&amp;c=2">the docs</a> now')
    const link = content.querySelector<HTMLElement>(".cm-md-link")!

    expect(first(content).textContent).toBe("see the docs now")
    link.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(opened).toHaveBeenCalledWith("https://example.com/a?b=1&c=2")
  })

  it("draws a picture, in a link too", () => {
    const content = show('x <a href="https://example.com"><img src="https://example.com/i.png" alt="Badge" height="20"></a> y')
    const image = content.querySelector("img.cm-md-image") as HTMLImageElement

    expect(image.alt).toBe("Badge")
    expect(image.style.height).toBe("20px")
    expect(image.closest(".cm-md-link")).not.toBeNull()
    expect(first(content).textContent).toBe("x  y")
  })

  it("breaks the line at a <br>, but not twice at the end of one", () => {
    expect(show("one<br>two").querySelectorAll(".cm-line")[0].querySelectorAll("br")).toHaveLength(1)
    view!.destroy()
    const ended = first(show("one<br />\ntwo"))
    expect(ended.textContent).toBe("one")
    expect(ended.querySelector(".cm-md-html-break")).toBeNull()
  })

  it("hides an anchor that only names a place", () => {
    expect(first(show('<a id="top"></a>Words')).textContent).toBe("Words")
  })

  it("shows the tags on the caret's line, and leaves code and unknown tags alone", () => {
    expect(first(show("a <b>x</b> z", 1)).textContent).toBe("a <b>x</b> z")
    view!.destroy()
    expect(first(show("`<b>x</b>` and <Tag>y</Tag> and <b>open")).textContent).toBe("<b>x</b> and <Tag>y</Tag> and <b>open")
  })

  it("draws the same in a table's cell", () => {
    const content = show('| A | B |\n| --- | --- |\n| <strong>one</strong> | <a href="https://example.com">two</a> <img src="https://example.com/i.png" alt="Three"> |')

    expect(content.querySelector("td .cm-md-strong")?.textContent).toBe("one")
    expect(content.querySelector<HTMLElement>("td .cm-md-link")?.dataset.href).toBe("https://example.com")
    expect(content.querySelector("td")?.parentElement?.textContent).not.toContain("<")
    expect(content.querySelector<HTMLImageElement>("td img")?.alt).toBe("Three")
  })
})

it("leaves a tag escaped to be read as itself", () => {
  expect(first(show("write \\<br/> or \\<kbd>K</kbd> \\\\<kbd>Q</kbd>")).textContent).toBe("write <br/> or <kbd>K</kbd> \\Q")
})

it("draws a cell's link with brackets among its words", () => {
  const link = show("| a |\n| --- |\n| [see [**1**]](https://x.dev) |").querySelector("td .cm-md-link")!

  expect(link.textContent).toBe("see [1]")
  expect(link.querySelector(".cm-md-strong")?.textContent).toBe("1")
})
