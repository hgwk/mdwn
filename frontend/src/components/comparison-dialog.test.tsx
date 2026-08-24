// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ComparisonDialog } from "@/components/comparison-dialog"

const candidates = [
  { path: "/w/beta.md", label: "beta" },
  { path: "/w/notes/beta.md", label: "notes/beta" },
]

function show(overrides: Partial<Parameters<typeof ComparisonDialog>[0]> = {}) {
  const props = {
    open: true,
    activeLabel: "alpha",
    candidates,
    onOpenChange: () => {},
    onCompare: () => {},
    ...overrides,
  }
  return render(<ComparisonDialog {...props} />)
}

afterEach(cleanup)

describe("choosing what to compare with", () => {
  it("offers the other open documents by the names the tabs use", () => {
    show()

    const options = [...screen.getByRole("combobox").querySelectorAll("option")].map((o) => o.textContent)
    expect(options).toEqual(["beta", "notes/beta"])
  })

  it("names the document already in front of the reader", () => {
    show()

    expect(screen.getByText(/Choose the document to put beside/)).toBeTruthy()
    expect(screen.getByText(/alpha/)).toBeTruthy()
  })

  it("hands back the chosen path and closes", () => {
    const onCompare = vi.fn()
    const onOpenChange = vi.fn()
    show({ onCompare, onOpenChange })

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "/w/notes/beta.md" } })
    fireEvent.click(screen.getByRole("button", { name: "Compare" }))

    expect(onCompare).toHaveBeenCalledWith("/w/notes/beta.md")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  // With nothing to compare against, the dialog says so rather than offering an
  // empty control that appears to work.
  it("says what is missing when there is no second document", () => {
    show({ candidates: [] })

    expect(screen.getByText(/Open a second document/)).toBeTruthy()
    expect((screen.getByRole("combobox") as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: "Compare" }) as HTMLButtonElement).disabled).toBe(true)
  })
})
