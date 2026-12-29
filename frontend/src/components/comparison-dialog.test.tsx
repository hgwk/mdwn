// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ComparisonDialog } from "@/components/comparison-dialog"

// The dialog asks for the comparison's code ahead of time, and a test here can be
// over before it has arrived.
vi.mock("@/components/comparison-pane", () => ({ loadComparison: async () => {} }))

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

describe("a long label in the description", () => {
  // Measured in the app on a 198-character document name: the tab, the sidebar
  // row and the footer all truncated it, and this description was the only
  // surface that spelled it out, wrapping to four lines and driving the dialog's
  // height from a filename. save-alert does the same job with shortenPath.
  const long = "long-title-".repeat(18)

  it("shortens the name it puts in the sentence", () => {
    show({ activeLabel: long })

    const description = screen.getByText(/Choose the document to put beside/)
    expect(description.textContent).toContain("…")
    expect(description.textContent!.length).toBeLessThan(120)
  })

  it("keeps the end of a label, which is the part that identifies it", () => {
    show({ activeLabel: "deep/folder/chain/".repeat(6) + "report" })

    const description = screen.getByText(/Choose the document to put beside/)
    expect(description.textContent).toContain("report")
  })

  it("leaves a label that already fits exactly as it is", () => {
    show({ activeLabel: "notes/beta" })

    const description = screen.getByText(/Choose the document to put beside/)
    expect(description.textContent).toContain("“notes/beta”")
    expect(description.textContent).not.toContain("…")
  })
})

/** Shortening bounds the name to 48 glyphs, and this dialog already does that -
    but 48 unbreakable wide glyphs are still 487px of one word, and in the
    running app at the app's own minimum window width that widened the 384px
    dialog's content past its frame: the select was cut off, Cancel was sliced
    in half, and Compare was clipped away entirely, so the reader could not
    accept the dialog at all. Every other prompt here pairs the shortening with
    a wrap for exactly this shape. */
describe("a name with no break in it", () => {
  it("is allowed to wrap so it cannot push the buttons out of the dialog", () => {
    show({ activeLabel: "W".repeat(44) + ".md" })

    const sentence = screen.getByText(/Choose the document to put beside/)
    expect(sentence.className).toContain("[overflow-wrap:anywhere]")
  })

  it("wraps the empty-handed sentence too, since the reader's name is not in it", () => {
    show({ candidates: [] })

    expect(screen.getByText(/Open a second document/).className).toContain("[overflow-wrap:anywhere]")
  })
})

