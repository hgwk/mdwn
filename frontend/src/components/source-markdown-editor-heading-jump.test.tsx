// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { HeadingJumpDialog } from "@/components/heading-jump-dialog"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { holdRevealFor, requestRevealLine } from "@/lib/reveal-line"

const content = "# Intro\n\nsome text\n\n## Setup\n\nmore\n\n## Usage\n\nend\n"

describe("going to a heading", () => {
  afterEach(cleanup)

  it("lists every heading in order and answers with the chosen one's line", () => {
    const onJump = vi.fn()
    render(<HeadingJumpDialog open content={content} onOpenChange={() => {}} onJump={onJump} />)
    const field = screen.getByRole("combobox", { name: "Heading" })
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Intro", "Setup", "Usage"])

    fireEvent.change(field, { target: { value: "usa" } })
    fireEvent.keyDown(field, { key: "Enter" })

    expect(onJump).toHaveBeenCalledWith(9)
  })

  it("moves the source editor's caret to a requested line, changing nothing", () => {
    const view = render(<SourceMarkdownEditor documentSession={1} content={content} onChange={() => {}} />)
    const editor = EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-content")!)!

    requestRevealLine(9)

    expect(editor.state.doc.lineAt(editor.state.selection.main.head).text).toBe("## Usage")
    expect(editor.state.doc.toString()).toBe(content)
  })

  it("ignores a line past the end of the document", () => {
    const view = render(<SourceMarkdownEditor documentSession={1} content={content} onChange={() => {}} />)
    const editor = EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-content")!)!

    const before = editor.state.selection.main.head

    requestRevealLine(999)

    expect(editor.state.selection.main.head).toBe(before)
  })

  /** A search result in a document still opening: its editor takes the line. */
  it("puts the caret on a line held for it when it is built", () => {
    holdRevealFor("/w/slow.md", 5)
    // The one still in front may be built again meanwhile, and leaves it alone.
    const before = render(<SourceMarkdownEditor documentSession={3} content={content} location={{ workspacePath: "/w", documentPath: "/w/front.md" }} onChange={() => {}} />)
    const front = EditorView.findFromDOM(before.container.querySelector<HTMLElement>(".cm-content")!)!
    expect(front.state.selection.main.head).toBe(0)
    before.unmount()
    const view = render(<SourceMarkdownEditor documentSession={2} content={content} location={{ workspacePath: "/w", documentPath: "/w/slow.md" }} onChange={() => {}} />)
    const editor = EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-content")!)!

    expect(editor.state.doc.lineAt(editor.state.selection.main.head).text).toBe("## Setup")
  })
})
