// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TreeRowName } from "@/components/tree-row-name"

describe("TreeRowName", () => {
  afterEach(cleanup)

  it("keeps the typed name visible when the rename is refused", async () => {
    const onCommit = vi.fn().mockRejectedValue(new Error("that name already exists"))
    render(<TreeRowName name="note.md" depth={0} onCommit={onCommit} onCancel={() => {}} />)
    const field = screen.getByRole("textbox", { name: "Rename note.md" })
    fireEvent.input(field, { target: { value: "taken.md" } })

    fireEvent.keyDown(field, { key: "Enter" })

    const reason = await waitFor(() => {
      const id = field.getAttribute("aria-describedby")
      const found = id ? document.getElementById(id) : null
      if (!found) throw new Error("no reason yet")
      return found
    })
    expect(reason.textContent).toMatch(/already exists/)
    expect((field as HTMLInputElement).value).toBe("taken.md")
    expect(field.getAttribute("aria-invalid")).toBe("true")
  })

  /** The refusal reached the reader twice: this element and the workspace alert
      strip both carried the same sentence as role=alert, so a screen reader said
      it and then said it again. Measured in the running app, refusing a rename
      onto a case variant of an existing name - "an item with that name already
      exists" in both. This row is not inside a modal, so the strip is in front of
      the reader and does the announcing; this element's job is to be what the
      field points at, which needs no role. */
  it("leaves the announcing to the alert strip", async () => {
    const onCommit = vi.fn().mockRejectedValue(new Error("that name already exists"))
    render(<TreeRowName name="note.md" depth={0} onCommit={onCommit} onCancel={() => {}} />)
    const field = screen.getByRole("textbox", { name: "Rename note.md" })
    fireEvent.input(field, { target: { value: "taken.md" } })

    fireEvent.keyDown(field, { key: "Enter" })

    await waitFor(() => expect(field.getAttribute("aria-describedby")).toBeTruthy())
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("submits only once while a rename is pending", () => {
    const onCommit = vi.fn(() => new Promise<void>(() => {}))
    render(<TreeRowName name="note.md" depth={0} onCommit={onCommit} onCancel={() => {}} />)
    const field = screen.getByRole("textbox")
    fireEvent.input(field, { target: { value: "next.md" } })

    fireEvent.keyDown(field, { key: "Enter" })
    fireEvent.blur(field)

    expect(onCommit).toHaveBeenCalledOnce()
  })

  it("cancels without committing on Escape", () => {
    const onCommit = vi.fn(async () => {})
    const onCancel = vi.fn()
    render(<TreeRowName name="note.md" depth={0} onCommit={onCommit} onCancel={onCancel} />)
    const field = screen.getByRole("textbox")
    fireEvent.input(field, { target: { value: "next.md" } })

    fireEvent.keyDown(field, { key: "Escape" })
    fireEvent.blur(field)

    expect(onCancel).toHaveBeenCalledOnce()
    expect(onCommit).not.toHaveBeenCalled()
  })
})
