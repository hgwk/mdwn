// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CommandPaletteDialog } from "@/components/command-palette-dialog"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { markdownWriting } from "@/editor/markdown-writing"

const all = () => true

/** A document in front, for the editor's own commands. */
function withDocument(doc: string) {
  const panel = document.body.appendChild(document.createElement("div"))
  panel.id = DOCUMENT_PANEL_ID
  const view = new EditorView({ parent: panel, state: EditorState.create({ doc, extensions: markdownWriting() }) })
  return { view, away: () => { view.destroy(); panel.remove() } }
}

describe("the command palette", () => {
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("finds a window command by part of its name and runs it once the dialog is gone", () => {
    vi.useFakeTimers()
    const run = vi.fn()
    const changed = vi.fn()
    render(<CommandPaletteDialog open onOpenChange={changed} onRunCommand={run} listed={all} />)
    const field = screen.getByRole("combobox", { name: "Command" })

    fireEvent.change(field, { target: { value: "quick" } })
    fireEvent.keyDown(field, { key: "Enter" })
    expect(changed).toHaveBeenCalledWith(false)
    vi.runAllTimers()

    expect(run).toHaveBeenCalledWith("quick-open")
  })

  it("lists the editor's commands with their shortcuts, and not itself", () => {
    const { away } = withDocument("x")
    render(<CommandPaletteDialog open onOpenChange={vi.fn()} onRunCommand={vi.fn()} listed={all} />)

    const labels = screen.getAllByRole("option").map((option) => option.textContent ?? "")
    expect(labels.some((label) => label.startsWith("Bold"))).toBe(true)
    expect(labels.some((label) => label.startsWith("Fold all sections"))).toBe(true)
    expect(labels.some((label) => label.startsWith("Command palette"))).toBe(false)
    away()
  })

  it("lists the table commands when the caret is in a table, and runs them there", () => {
    vi.useFakeTimers()
    const { view, away } = withDocument("x\n\n| a |\n| --- |")
    const palette = <CommandPaletteDialog open onOpenChange={vi.fn()} onRunCommand={vi.fn()} listed={all} />
    const listed = () => screen.queryAllByRole("option").filter((option) => option.textContent?.startsWith("Table:")).length

    render(palette)
    expect(listed()).toBe(0)
    cleanup()
    view.dispatch({ selection: { anchor: 5 } })
    render(palette)
    expect(listed()).toBe(9)
    const field = screen.getByRole("combobox", { name: "Command" })
    fireEvent.change(field, { target: { value: "row below" } })
    fireEvent.keyDown(field, { key: "Enter" })
    vi.runAllTimers()

    expect(view.state.doc.toString()).toBe("x\n\n| a |\n| --- |\n|  |")
    away()
  })

  it("leaves out what would do nothing: a dimmed command, and the editor's without a document", () => {
    render(<CommandPaletteDialog open onOpenChange={vi.fn()} onRunCommand={vi.fn()} listed={(command) => command !== "save"} />)

    const labels = screen.getAllByRole("option").map((option) => option.textContent ?? "")
    expect(labels.some((label) => label.startsWith("New document"))).toBe(true)
    expect(labels.some((label) => /^(Save|Bold|Insert table)/.test(label))).toBe(false)
  })
})
