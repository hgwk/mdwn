// @vitest-environment jsdom
import { EditorSelection } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { OutlinePane } from "@/components/outline-pane"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"

const text = "before\n\n# Intro\n\nsome text\n\n## Setup\n\nmore\n\n## Usage\n\nend\n"
const rows = () => screen.queryAllByRole("treeitem")
const current = () => rows().find((row) => row.getAttribute("aria-current"))?.textContent

function Window({ content }: { content: string }) {
  return (
    <>
      <section id={DOCUMENT_PANEL_ID}><SourceMarkdownEditor documentSession={1} content={content} onChange={() => {}} /></section>
      <OutlinePane content={content} />
    </>
  )
}
const editor = () => EditorView.findFromDOM(document.querySelector<HTMLElement>(".cm-content")!)!
async function caretOn(line: number) {
  await act(async () => {
    editor().focus()
    editor().dispatch({ selection: EditorSelection.cursor(editor().state.doc.line(line).from) })
    document.dispatchEvent(new Event("selectionchange"))
    await vi.advanceTimersByTimeAsync(50)
  })
}

describe("the outline", () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("lists the headings with their levels, in a tree with one stop for Tab", () => {
    render(<Window content={text} />)
    expect(screen.getByRole("tree", { name: "Outline" })).toBeTruthy()
    expect(rows().map((row) => [row.textContent, row.getAttribute("aria-level")])).toEqual([["Intro", "1"], ["Setup", "2"], ["Usage", "2"]])
    expect(rows().filter((row) => row.tabIndex === 0)).toHaveLength(1)
  })

  it("marks the heading the caret is under, and none above the first", async () => {
    render(<Window content={text} />)
    await caretOn(9)
    expect(current()).toBe("Setup")
    await caretOn(11)
    expect(current()).toBe("Usage")
    await caretOn(1)
    expect(current()).toBeUndefined()
  })

  it("goes to the heading that is pressed, by mouse or by keyboard", async () => {
    render(<Window content={text} />)
    const line = () => editor().state.doc.lineAt(editor().state.selection.main.head).number
    fireEvent.click(rows()[1])
    expect(line()).toBe(7)

    act(() => rows()[1].focus())
    fireEvent.keyDown(rows()[1], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows()[2])
    fireEvent.keyDown(rows()[2], { key: "Enter" })
    expect(line()).toBe(11)
    expect(editor().hasFocus).toBe(true)

    act(() => rows()[2].focus())
    fireEvent.keyDown(rows()[2], { key: "Home" })
    expect(document.activeElement).toBe(rows()[0])
    fireEvent.keyDown(rows()[0], { key: "Escape" })
    expect(editor().hasFocus).toBe(true)
    expect(line()).toBe(11)
  })

  it("follows the text once typing pauses, and goes to where a heading is by then", async () => {
    const view = render(<Window content={text} />)
    view.rerender(<Window content={`new\nlines\n${text}`} />)
    fireEvent.click(rows()[1])
    expect(editor().state.doc.lineAt(editor().state.selection.main.head).text).toBe("## Setup")

    view.rerender(<Window content={text.replace("Usage", "Use")} />)
    expect(rows()[2].textContent).toBe("Usage")
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(rows()[2].textContent).toBe("Use")
  })

  it("draws the rows in view of thousands, and still goes to the last by keyboard", () => {
    render(<Window content={Array.from({ length: 5000 }, (_, i) => `# ${i}\n`).join("")} />)
    expect(rows().length).toBeLessThan(100)

    act(() => rows()[0].focus())
    fireEvent.keyDown(rows()[0], { key: "End" })
    expect(document.activeElement?.textContent).toBe("4999")
    expect(document.activeElement?.getAttribute("aria-posinset")).toBe("5000")
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" })
    fireEvent.keyDown(document.activeElement!, { key: "Enter" })
    expect(editor().state.doc.lineAt(editor().state.selection.main.head).text).toBe("# 4998")
  })

  it("says that there are no headings, and names an empty one", async () => {
    const view = render(<Window content="plain" />)
    expect(screen.getByText("This document has no headings.")).toBeTruthy()
    view.rerender(<Window content={"#\n"} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(rows()[0].textContent).toBe("(empty heading)")
  })
})
