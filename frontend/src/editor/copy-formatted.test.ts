// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

import { markdownToHtml } from "@/editor/copy-formatted"
import { formattingKeymap } from "@/editor/formatting"
import { markdownWriting } from "@/editor/markdown-writing"

function copyWith(doc: string, selection: { anchor: number, head?: number }, shift: boolean) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection, extensions: markdownWriting() }) })
  const written: Record<string, string> = {}
  // jsdom has no clipboard: the copy the browser would raise is raised here.
  document.execCommand = vi.fn(() => {
    const event = new Event("copy", { bubbles: true, cancelable: true })
    Object.defineProperty(event, "clipboardData", { value: { setData: (type: string, value: string) => { written[type] = value } } })
    view.contentDOM.dispatchEvent(event)
    return true
  })
  const binding = formattingKeymap.find((entry) => entry.key === "Mod-Shift-c")!
  const handled = shift ? binding.run!(view) : false
  return { handled, written }
}

describe("copying formatted", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("puts the rendering beside the Markdown on Cmd+Shift+C", () => {
    const doc = "# Title\n\nSome **bold** and a [link](https://x.dev).\n"
    const { handled, written } = copyWith(doc, { anchor: 0, head: doc.length }, true)

    expect(handled).toBe(true)
    expect(written["text/plain"]).toBe(doc)
    expect(written["text/html"]).toContain("<h1>Title</h1>")
    expect(written["text/html"]).toContain("<strong>bold</strong>")
    expect(written["text/html"]).toContain('<a href="https://x.dev">link</a>')
  })

  it("takes the whole document when nothing is selected", () => {
    const { written } = copyWith("- one\n- two\n", { anchor: 0 }, true)

    expect(written["text/html"]).toContain("<li>two</li>")
  })

  it("leaves out front matter, raises footnotes, and names a callout", () => {
    const html = markdownToHtml("---\ntitle: x\n---\nA claim[^1].\n\n> [!NOTE] Heads up\n> body\n\n[^1]: The source.\n")

    expect(html).not.toContain("title: x")
    expect(html).toContain("<sup>1</sup>")
    expect(html).toContain("The source.")
    expect(html).toContain("<strong>Note</strong>")
  })

  it("shows raw HTML as text, and keeps a workspace picture's path to itself", () => {
    const html = markdownToHtml("<script>alert(1)</script>\n\n![Chart](images/a.png) ![Web](https://x.dev/a.png)\n")

    expect(html).not.toContain("<script>")
    expect(html).not.toContain("images/a.png")
    expect(html).toContain("[Chart]")
    expect(html).toContain('<img src="https://x.dev/a.png"')
  })

  it("renders a table", () => {
    expect(markdownToHtml("| a | b |\n| --- | --- |\n| 1 | 2 |\n")).toContain("<table>")
  })

  it("falls back to the asynchronous clipboard when no copy event is raised", async () => {
    const write = vi.fn(() => Promise.resolve())
    const items: Record<string, Blob>[] = []
    vi.stubGlobal("ClipboardItem", class { constructor(parts: Record<string, Blob>) { items.push(parts) } })
    Object.defineProperty(navigator, "clipboard", { value: { write }, configurable: true })
    document.execCommand = vi.fn(() => false)
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "**b**\n", extensions: markdownWriting() }) })

    formattingKeymap.find((entry) => entry.key === "Mod-Shift-c")!.run!(view)

    expect(write).toHaveBeenCalledTimes(1)
    expect(await items[0]["text/html"].text()).toContain("<strong>b</strong>")
    vi.unstubAllGlobals()
  })
})
