// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it, vi } from "vitest"

const opened = vi.hoisted(() => vi.fn())
vi.mock("../../wailsjs/runtime/runtime", () => ({ BrowserOpenURL: opened }))

import { followLinks, linkTargetAt } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"
import { OPEN_MARKDOWN_LINK_EVENT } from "@/lib/markdown-link"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
  opened.mockReset()
})

function show(doc: string, caret = 0, refused = vi.fn()) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc, selection: { anchor: caret },
      extensions: [markdown({ extensions: [GFM] }), livePreview(), followLinks(() => refused)],
    }),
  })
  return view
}

function press(editor: EditorView, line: number, init: MouseEventInit = {}) {
  const link = editor.contentDOM.querySelectorAll(".cm-line")[line - 1].querySelector(".cm-md-link")!
  const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, ...init })
  link.dispatchEvent(event)
  return event
}

describe("following a link in the editor", () => {
  it("reads the target of a link, an autolink and a bare address", () => {
    const state = EditorState.create({
      doc: "[a](x.md) <https://y.com> https://z.com [ref]",
      extensions: markdown({ extensions: [GFM] }),
    })
    expect(linkTargetAt(state, 1)).toBe("x.md")
    expect(linkTargetAt(state, 12)).toBe("https://y.com")
    expect(linkTargetAt(state, 30)).toBe("https://z.com")
    expect(linkTargetAt(state, 42)).toBeNull()
  })

  it("opens a web address pressed on a line the reader is not writing on", () => {
    const editor = show("first\nsee [docs](https://example.com) here")

    const event = press(editor, 2)

    expect(event.defaultPrevented).toBe(true)
    expect(opened).toHaveBeenCalledWith("https://example.com/")
  })

  it("asks the app to open a Markdown document", () => {
    const editor = show("first\n[next](notes/next.md)")
    const asked = vi.fn()
    window.addEventListener(OPEN_MARKDOWN_LINK_EVENT, asked)

    press(editor, 2)

    window.removeEventListener(OPEN_MARKDOWN_LINK_EVENT, asked)
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toEqual({ href: "notes/next.md" })
  })

  /** The line being written shows its Markdown, and a press there is a press
      in the text. */
  it("places the caret instead on the line being written", () => {
    const editor = show("see [docs](https://example.com)", 1)

    press(editor, 1)

    expect(opened).not.toHaveBeenCalled()
  })

  it("follows from the line being written with Cmd held", () => {
    const editor = show("see [docs](https://example.com)", 1)

    press(editor, 1, { metaKey: true })

    expect(opened).toHaveBeenCalledWith("https://example.com/")
  })

  it("says so about a link it will not follow", () => {
    const refused = vi.fn()
    const editor = show("first\n[file](notes.txt)", 0, refused)

    press(editor, 2)

    expect(refused.mock.calls[0][0]).toContain("notes.txt")
  })

  it("leaves a right press to the menu", () => {
    const editor = show("first\n[docs](https://example.com)")

    press(editor, 2, { button: 2 })

    expect(opened).not.toHaveBeenCalled()
  })
})
