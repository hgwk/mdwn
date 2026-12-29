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

  /** Twenty presses into the command palette the choice was below the list's
      edge and Enter ran something the reader could not see. */
  it("keeps the choice in view as the arrow keys move it, and leaves the list still under the mouse", () => {
    const scrolled: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id) }
    try {
      const { field } = show()
      const options = screen.getAllByRole("option")
      scrolled.length = 0

      fireEvent.keyDown(field, { key: "ArrowDown" })
      expect(scrolled).toEqual([options[1].id])

      fireEvent.mouseMove(options[2], { movementY: 3 })
      expect(field.getAttribute("aria-activedescendant")).toBe(options[2].id)
      expect(scrolled).toEqual([options[1].id])
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  /** Scrolling the list under a resting pointer sends a move that went nowhere,
      which would take the choice back from the keyboard. */
  it("does not take the choice from a pointer that did not move", () => {
    const { field } = show()
    const options = screen.getAllByRole("option")
    const still = new MouseEvent("mousemove", { bubbles: true })
    Object.defineProperties(still, { movementX: { value: 0 }, movementY: { value: 0 } })

    fireEvent(options[2], still)

    expect(field.getAttribute("aria-activedescendant")).toBe(options[0].id)
  })
})
