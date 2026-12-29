// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

const opened = vi.hoisted(() => vi.fn())
vi.mock("../../wailsjs/runtime/runtime", () => ({ BrowserOpenURL: opened }))

import { documentLocation } from "@/editor/document-location"
import { liveHtmlBlocks } from "@/editor/html-blocks"
import { liveInlineHtml } from "@/editor/inline-html"
import { followLinks } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"
import { markdownSyntax } from "@/editor/markdown-syntax"

let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
  opened.mockClear()
  document.body.replaceChildren()
})

function show(doc: string, caret = doc.length) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc, selection: { anchor: caret },
      extensions: [
        markdown({ extensions: markdownSyntax }), livePreview(), liveInlineHtml, liveHtmlBlocks, followLinks(() => undefined),
        documentLocation.of({ workspacePath: "/w", documentPath: "/w/README.md" }),
      ],
    }),
  })
  forceParsing(view, doc.length, 5000)
  return view
}
const drawn = () => view!.contentDOM.querySelector<HTMLElement>(".cm-md-html")

const header = `<div align="center">
  <h1>Project</h1>
  <p><strong>Fast</strong> &amp; <em>small</em></p>
  <a href="https://example.com"><img src="docs/logo.png" width="120" alt="Logo"></a>
</div>`

describe("a block of HTML", () => {
  it("is drawn as what it says, and stays as typed", () => {
    const doc = `${header}\n\nafter\n`
    show(doc)

    expect(drawn()?.textContent).not.toContain("<")
    expect(drawn()?.querySelector(".cm-md-heading-1")?.textContent).toBe("Project")
    expect(drawn()?.querySelector(".cm-md-strong")?.textContent).toBe("Fast")
    expect(drawn()?.textContent).toContain("Fast & small")
    expect(drawn()?.querySelector<HTMLElement>("div[style]")?.style.textAlign).toBe("center")
    const image = drawn()?.querySelector("img")
    expect(image?.getAttribute("src")).toBe("/workspace-image/docs/logo.png")
    expect(image?.style.width).toBe("120px")
    expect(view!.state.doc.toString()).toBe(doc)
  })

  it("shows its text while the caret is on any of its lines", () => {
    show(`${header}\n\nafter\n`, header.indexOf("<p>"))

    expect(drawn()).toBeNull()
    expect(view!.contentDOM.textContent).toContain('<div align="center">')
  })

  it("puts the caret in it when it is pressed, and follows a link in it", () => {
    show(`before\n\n${header}\n\nafter\n`)
    drawn()!.querySelector("img")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(opened).toHaveBeenCalledWith("https://example.com/")
    expect(drawn()).not.toBeNull()

    drawn()!.querySelector(".cm-md-heading-1")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(view!.state.selection.main.head).toBe("before\n\n".length)
    expect(drawn()).toBeNull()
  })

  it("draws a table with its cells side by side", () => {
    show("<table>\n<tr><th>Tool</th><th>For</th></tr>\n<tr><td>rg</td><td>search</td></tr>\n</table>\n\nafter\n")

    expect([...drawn()!.querySelectorAll("tr")].map((row) => [...row.children].map((cell) => cell.textContent)))
      .toEqual([["Tool", "For"], ["rg", "search"]])
  })

  it("draws what a disclosure is called, and leaves what it holds to the Markdown", () => {
    show("<details>\n<summary>More <b>here</b></summary>\n\nHidden **text**\n\n</details>\n\nafter\n")

    expect(drawn()?.querySelector(".cm-md-html-summary")?.textContent).toBe("More here")
    expect(view!.contentDOM.querySelectorAll(".cm-md-strong")).toHaveLength(2)
    // Nothing to draw for the closing tag, which stays there to be seen.
    expect(view!.contentDOM.textContent).toContain("</details>")
    expect(view!.contentDOM.querySelectorAll(".cm-md-html-tags")).toHaveLength(1)
  })

  it.each([
    ["an instruction to an agent", "<good-example>\nWrite the test first.\n</good-example>"],
    ["a script", "<div>\n<script>window.ran = true</script>\n</div>"],
    ["a frame", '<div><iframe src="https://example.com"></iframe></div>'],
    ["a form", '<div><input value="x"><button>Go</button></div>'],
  ])("leaves %s as the text it is", (_, html) => {
    show(`${html}\n\nafter\n`)

    expect(drawn()).toBeNull()
    expect(view!.contentDOM.textContent).toContain(html.split("\n")[0])
  })

  it("carries over nothing a document could run or restyle the window with", () => {
    show('<div onclick="window.ran = true" style="position:fixed" class="cm-md-link" id="root"><img src="x.png" onerror="window.ran = true"><a href="javascript:window.ran = true">go</a></div>\n\nafter\n')

    const markup = drawn()!.innerHTML
    expect(markup).not.toMatch(/onclick|onerror|position|id=/)
    drawn()!.querySelector(".cm-md-link")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(opened).not.toHaveBeenCalled()
    expect("ran" in window).toBe(false)
  })

  /** A change to the document from somewhere else, the caret staying outside. */
  const edit = (from: number, to: number, insert: string) => {
    view!.dispatch({ changes: { from, to, insert } })
    forceParsing(view!, view!.state.doc.length, 5000)
  }

  it("follows its block through edits elsewhere, and is found again when one makes or ends it", () => {
    show("start\n\n<p>one</p>\n\nafter\n")
    edit(0, 0, "more ")
    expect(drawn()?.textContent).toBe("one")

    const end = view!.state.doc.toString().indexOf("</p>") + 4
    edit(end + 1, end + 1, "joined to it")
    expect(drawn()?.textContent).toContain("joined to it")

    edit(0, 0, "```\n")
    expect(drawn()).toBeNull()
    edit(0, 4, "")
    expect(drawn()).not.toBeNull()

    edit(0, 0, "<h2>New</h2>\n\n")
    expect(view!.contentDOM.querySelectorAll(".cm-md-html")).toHaveLength(2)
  })

  it.each([
    ["in a sentence", "![a](https://example.com/a.png)"],
    ["in a block of HTML", '<p><img src="https://example.com/a.png"></p>'],
  ])("has the editor measure again when a picture %s arrives", (_, written) => {
    show(`${written}\n\nafter\n`)
    const measured = vi.spyOn(view!, "requestMeasure")
    view!.contentDOM.querySelector("img.cm-md-image")!.dispatchEvent(new Event("load"))
    expect(measured).toHaveBeenCalled()
  })

  it("is drawn when the document opens on it, until the reader does something there", () => {
    const doc = `${header}\n\nafter\n`
    show(doc, 0)
    expect(drawn()).not.toBeNull()
    // The restored place of a tab coming back is the same one.
    view!.dispatch({ selection: { anchor: 0 } })
    expect(drawn()).not.toBeNull()

    drawn()!.querySelector(".cm-md-heading-1")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(drawn()).toBeNull()
  })

  it("shows its text once something is typed before it", () => {
    show(`${header}\n\nafter\n`, 0)
    view!.dispatch({ changes: { from: 0, insert: " " }, selection: { anchor: 1 }, userEvent: "input.type" })
    expect(drawn()).toBeNull()
  })
})
