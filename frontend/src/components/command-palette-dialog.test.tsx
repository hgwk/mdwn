// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CommandPaletteDialog } from "@/components/command-palette-dialog"

describe("the command palette", () => {
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("finds a window command by part of its name and runs it once the dialog is gone", () => {
    vi.useFakeTimers()
    const run = vi.fn()
    const changed = vi.fn()
    render(<CommandPaletteDialog open onOpenChange={changed} onRunCommand={run} />)
    const field = screen.getByRole("combobox", { name: "Command" })

    fireEvent.change(field, { target: { value: "quick" } })
    fireEvent.keyDown(field, { key: "Enter" })
    expect(changed).toHaveBeenCalledWith(false)
    vi.runAllTimers()

    expect(run).toHaveBeenCalledWith("quick-open")
  })

  it("lists the editor's commands with their shortcuts, and not itself", () => {
    render(<CommandPaletteDialog open onOpenChange={vi.fn()} onRunCommand={vi.fn()} />)

    const labels = screen.getAllByRole("option").map((option) => option.textContent ?? "")
    expect(labels.some((label) => label.startsWith("Bold"))).toBe(true)
    expect(labels.some((label) => label.startsWith("Fold all sections"))).toBe(true)
    expect(labels.some((label) => label.startsWith("Command palette"))).toBe(false)
  })
})
