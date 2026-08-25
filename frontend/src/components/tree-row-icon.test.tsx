// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TreeRowIcon } from "@/components/tree-row-icon"

vi.mock("../../wailsjs/go/main/App", () => ({ ShowCharacterPalette: vi.fn() }))

function show(overrides: Partial<Parameters<typeof TreeRowIcon>[0]> = {}) {
  const props = {
    name: "projects",
    depth: 0,
    onCommit: async () => {},
    onCancel: () => {},
    ...overrides,
  }
  return render(<TreeRowIcon {...props} />)
}

const field = () => screen.getByRole("textbox", { name: /icon for projects/i })

afterEach(cleanup)

/** The dialog this replaces was heavier than what it asked for: a whole sheet
    over the window to receive one character. The palette types into whatever has
    focus rather than handing a value back, so a field is what it needs - but the
    field can be the row itself, which is where renaming already happens. */
describe("picking a folder's icon in place", () => {
  it("takes the focus so the palette has somewhere to type", () => {
    show()

    expect(document.activeElement).toBe(field())
  })

  /** One pick is the whole interaction, so there is nothing to confirm. A wrong
      one costs a menu item - Reset Icon - which is cheaper than a button here. */
  it("sets the icon as soon as a character lands", async () => {
    const onCommit = vi.fn(async () => {})
    show({ onCommit })

    fireEvent.change(field(), { target: { value: "📁" } })

    expect(onCommit).toHaveBeenCalledWith("📁")
  })

  it("keeps a complete multi-codepoint emoji whole", async () => {
    const onCommit = vi.fn(async () => {})
    show({ onCommit })

    fireEvent.change(field(), { target: { value: "👩‍💻" } })

    expect(onCommit).toHaveBeenCalledWith("👩‍💻")
  })

  /** Typed rather than picked: the last character is the one meant, the same
      rule the dialog used. */
  it("keeps only the last character when several arrive at once", () => {
    const onCommit = vi.fn(async () => {})
    show({ onCommit })

    fireEvent.change(field(), { target: { value: "ab" } })

    expect(onCommit).toHaveBeenCalledWith("b")
  })

  it("leaves the folder alone on Escape", () => {
    const onCommit = vi.fn(async () => {})
    const onCancel = vi.fn()
    show({ onCommit, onCancel })

    fireEvent.keyDown(field(), { key: "Escape" })

    expect(onCancel).toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })

  /** Blur closes without setting anything. The rename field commits on blur
      because losing typing would hurt; one character is a single click to pick
      again, and committing on blur would fire if the palette ever took the
      focus for itself. */
  it("closes without setting anything when the focus goes elsewhere", () => {
    const onCommit = vi.fn(async () => {})
    const onCancel = vi.fn()
    show({ onCommit, onCancel })

    fireEvent.blur(field())

    expect(onCancel).toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it("asks only once while the native operation is still running", () => {
    const onCommit = vi.fn(() => new Promise<void>(() => {}))
    show({ onCommit })

    fireEvent.change(field(), { target: { value: "📁" } })
    fireEvent.change(field(), { target: { value: "📂" } })

    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  /** No role on the reason: the workspace alert strip carries the same sentence
      and this row is not inside a modal, so both being alerts made a screen
      reader say it twice. */
  it("keeps a refusal readable without announcing it twice", async () => {
    show({ onCommit: async () => { throw new Error("Error: the folder is read-only") } })

    fireEvent.change(field(), { target: { value: "📁" } })
    await Promise.resolve()

    const reason = await screen.findByText(/read-only/)
    expect(reason.getAttribute("role")).toBeNull()
    expect(field().getAttribute("aria-describedby")).toBe(reason.getAttribute("id"))
  })
})
