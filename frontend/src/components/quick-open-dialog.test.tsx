// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { QuickOpenDialog } from "@/components/quick-open-dialog"
import type { WorkspaceEntry } from "@/types"

const file = (relative: string) => ({
  name: relative.split("/").pop()!, path: `/w/${relative}`, relative, isDir: false, label: 0,
}) as WorkspaceEntry

const entries = [file("alpha.md"), file("beta.md"), file("notes/gamma.md")]

function show(onOpen = vi.fn(), onOpenChange = vi.fn()) {
  render(<QuickOpenDialog open entries={entries} onOpen={onOpen} onOpenChange={onOpenChange} />)
  return { onOpen, onOpenChange, field: screen.getByRole("combobox", { name: "Document name" }) }
}

describe("the quick open dialog", () => {
  afterEach(cleanup)

  it("opens the best match on Enter and closes", () => {
    const { onOpen, onOpenChange, field } = show()

    fireEvent.change(field, { target: { value: "gam" } })
    fireEvent.keyDown(field, { key: "Enter" })

    expect(onOpen).toHaveBeenCalledWith("/w/notes/gamma.md")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("moves the choice with the arrow keys, wrapping at the ends", () => {
    const { onOpen, field } = show()

    fireEvent.keyDown(field, { key: "ArrowUp" })
    expect(field.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[2].id)
    fireEvent.keyDown(field, { key: "ArrowDown" })
    fireEvent.keyDown(field, { key: "ArrowDown" })
    fireEvent.keyDown(field, { key: "Enter" })

    expect(onOpen).toHaveBeenCalledWith("/w/beta.md")
  })

  it("opens a clicked document", () => {
    const { onOpen } = show()

    fireEvent.click(screen.getByText("beta.md"))

    expect(onOpen).toHaveBeenCalledWith("/w/beta.md")
  })

  /** Enter that ends a Hangul composition commits the syllable; it is not a choice. */
  it("leaves Enter alone while an input method is composing", () => {
    const { onOpen, field } = show()

    fireEvent.keyDown(field, { key: "Enter", isComposing: true })

    expect(onOpen).not.toHaveBeenCalled()
  })

  it("offers the recently shown documents first before anything is typed", () => {
    render(<QuickOpenDialog open entries={entries} recent={["/w/notes/gamma.md", "/w/beta.md"]} onOpen={vi.fn()} onOpenChange={vi.fn()} />)

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      expect.stringContaining("gamma.md"), expect.stringContaining("beta.md"), expect.stringContaining("alpha.md"),
    ])
  })

  it("says so when nothing matches, and Enter does nothing", () => {
    const { onOpen, field } = show()

    fireEvent.change(field, { target: { value: "zzz" } })
    fireEvent.keyDown(field, { key: "Enter" })

    expect(screen.getByRole("status").textContent).toBe("No document matches.")
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("leaves alone the Enter WebKit sends to end a composition", () => {
    const { onOpen, field } = show()

    fireEvent.keyDown(field, { key: "Enter", keyCode: 229 })

    expect(onOpen).not.toHaveBeenCalled()
  })
})
