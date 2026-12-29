// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadFormattedCopy } from "@/editor/copy-formatted"
import { markdownToHtml } from "@/editor/formatted-html"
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

it("waits for its code when asked before that has come, still inside the keypress", async () => {
  vi.resetModules()
  const { copyFormatted } = await import("@/editor/copy-formatted")
  const write = vi.fn(async (_items: unknown[]) => {})
  vi.stubGlobal("ClipboardItem", class { constructor(readonly parts: Record<string, Blob | Promise<Blob>>) {} })
  vi.stubGlobal("navigator", { clipboard: { write } })
  const view = new EditorView({ state: EditorState.create({ doc: "# Title" }) })
  copyFormatted(view)
  expect(write).toHaveBeenCalledOnce()
  const [{ parts }] = write.mock.calls[0][0] as [{ parts: Record<string, Blob | Promise<Blob>> }]
  expect((await parts["text/plain"]).size).toBe("# Title".length)
  expect((await parts["text/html"]).size).toBeGreaterThan("<h1>Title</h1>".length)
  vi.unstubAllGlobals()
})

describe("copying formatted", () => {
  beforeAll(async () => { await loadFormattedCopy() })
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

  it("carries the HTML MDWN draws, without its attributes, and leaves out comments", () => {
    const html = markdownToHtml(`<div align="center" onclick="x()"><h2 style="color:red">Title</h2></div>

Water H<sub>2</sub>O, <kbd class="k">Cmd</kbd><br>next <a href="https://x.dev" onclick="x()">link</a> <a href="javascript:x()">bad</a> <!-- a note -->

<!-- another -->
`)

    expect(html).toContain('<div align="center"><h2>Title</h2></div>')
    expect(html).toContain("H<sub>2</sub>O, <kbd>Cmd</kbd><br>next")
    expect(html).toContain('<a href="https://x.dev">link</a>')
    expect(html).not.toMatch(/onclick|style=|javascript:|note|another/)
  })

  it("carries a disclosure open, under its summary", () => {
    const html = markdownToHtml("<details>\n<summary>More</summary>\n\nSome **words**\n\n</details>\n")

    expect(html).toContain("<p><strong>More</strong></p>")
    expect(html).toContain("Some <strong>words</strong>")
    expect(html).not.toMatch(/details|summary/)
  })

  it("keeps the picture in a block of HTML by the rules for any picture", () => {
    const html = markdownToHtml('<p><img src="docs/logo.png" alt="Logo"><img src="https://x.dev/a.png" alt="A" width="20"></p>\n')

    expect(html).not.toContain("docs/logo.png")
    expect(html).toContain("[Logo]")
    expect(html).toContain('<img src="https://x.dev/a.png" alt="A">')
  })

  it("shows a tag it does not know as the text it is, with all that is in it", () => {
    const html = markdownToHtml("<agent-tag>\n<b>kept</b>\n</agent-tag>\n")

    expect(html).toContain("&lt;agent-tag&gt;\n&lt;b&gt;kept&lt;/b&gt;\n&lt;/agent-tag&gt;")
  })

  it("draws a table's lines, which some programs only do when told", () => {
    expect(markdownToHtml("| a | b |\n| --- | --- |\n| 1 | 2 |\n")).toContain('<table border="1" cellspacing="0">')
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
    expect(await (await items[0]["text/html"]).text()).toContain("<strong>b</strong>")
    vi.unstubAllGlobals()
  })
})
