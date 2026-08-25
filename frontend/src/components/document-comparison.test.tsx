// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DocumentComparison } from "@/components/document-comparison"

function show(onClose = () => {}) {
  return render(
    <DocumentComparison
      left={{ label: "alpha.md", content: "shared\nalpha only\n" }}
      right={{ label: "beta.md", content: "shared\nbeta only\n" }}
      onClose={onClose}
    />,
  )
}

afterEach(cleanup)

describe("the comparison pane", () => {
  it("says what it is comparing, for the eye and for a reader who cannot see it", () => {
    const view = show()

    expect(screen.getByRole("region", { name: "Comparing alpha.md with beta.md" })).toBeTruthy()
    const panes = [...view.container.querySelectorAll(".cm-content")]
    expect(panes.map((pane) => pane.getAttribute("aria-label"))).toEqual(["alpha.md", "beta.md"])
  })

  it("draws both documents", () => {
    const view = show()

    const text = [...view.container.querySelectorAll(".cm-content")].map((pane) => pane.textContent)
    expect(text[0]).toContain("alpha only")
    expect(text[1]).toContain("beta only")
  })

  it("is left by Escape, the way every other surface here is left", () => {
    const onClose = vi.fn()
    const view = show(onClose)

    fireEvent.keyDown(view.container.querySelector(".mdwn-comparison")!, { key: "Escape" })

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("is left by the control that says so", () => {
    const onClose = vi.fn()
    show(onClose)

    fireEvent.click(screen.getByRole("button", { name: "Stop comparing" }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

})
