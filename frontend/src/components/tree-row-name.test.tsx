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

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/already exists/))
    expect((field as HTMLInputElement).value).toBe("taken.md")
    expect(field.getAttribute("aria-invalid")).toBe("true")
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
