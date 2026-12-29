// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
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

  it("follows its texts where the reader is, without being drawn again", () => {
    const sides = (left: string, right: string) => (
      <DocumentComparison left={{ label: "a", content: left }} right={{ label: "b", content: right }} onClose={() => {}} />
    )
    const view = render(sides("one\ntwo\nthree\n", "one\n"))
    const panes = [...view.container.querySelectorAll<HTMLElement>(".cm-editor")]
    const [left, right] = panes.map((pane) => EditorView.findFromDOM(pane)!)
    left.dispatch({ selection: { anchor: 8, head: 13 } })

    view.rerender(sides("zero\none\ntwo\nthree\r\nfour", "one\ntwo\n"))

    expect([...view.container.querySelectorAll(".cm-editor")]).toEqual(panes)
    expect([left, right].map((each) => each.state.doc.toString())).toEqual(["zero\none\ntwo\nthree\nfour", "one\ntwo\n"])
    const { from, to } = left.state.selection.main
    expect(left.state.sliceDoc(from, to)).toBe("three")

    // One selection at a time, as the window shows it.
    right.dispatch({ selection: { anchor: 0, head: 3 } })
    expect([left.state.selection.main.empty, right.state.selection.main.empty]).toEqual([true, false])
  })

  it("says beside its name that a file is gone, without being drawn again", () => {
    const sides = (gone?: boolean) => (
      <DocumentComparison left={{ label: "a", content: "x" }} right={{ label: "b", content: "y", gone }} onClose={() => {}} />
    )
    const view = render(sides())
    const pane = view.container.querySelector(".cm-editor")
    view.rerender(sides(true))
    expect(screen.getByText("b").parentElement?.textContent).toBe("b – no longer on disk")
    expect(view.container.querySelector(".cm-editor")).toBe(pane)
    expect(screen.getAllByText(/no longer on disk/)).toHaveLength(1)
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

  it("asks what it was opened to ask, and can be left without an answer", () => {
    const onClose = vi.fn(), onChoose = vi.fn()
    const pane = (busy: boolean) => (
      <DocumentComparison left={{ label: "mine", content: "a" }} right={{ label: "both", content: "b" }}
        onClose={onClose} choice={{ label: "Keep both", busy, onChoose }} />
    )
    const { rerender } = render(pane(false))
    fireEvent.click(screen.getByRole("button", { name: "Keep both" }))
    expect(onChoose).toHaveBeenCalledOnce()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onClose).toHaveBeenCalledOnce()
    rerender(pane(true))
    expect(screen.getByRole("button", { name: "Keep both" }).hasAttribute("disabled")).toBe(true)
  })

  /** Both labels give way together and the way out does not. They name the two
      documents being compared, so neither is the more important, and Done is the
      only thing in this header that does anything: measured at 1024 and 504px,
      the labels shared equally - 473 each, then 213 - while Done held 47px and
      stayed inside. */
  it("shares the labels' room between them", () => {
    render(
      <DocumentComparison
        left={{ label: "left", content: "a" }}
        right={{ label: "right", content: "b" }}
        onClose={() => {}}
      />,
    )

    // Not asserted of Done: every Button in this app is shrink-0 from its base
    // variant, so saying so here would pass whatever the header did.
    for (const label of ["left", "right"]) {
      const span = screen.getByTitle(label)
      expect(span.parentElement?.className).toContain("flex-1")
      expect(span.className).toContain("truncate")
      expect(span.className).not.toContain("shrink-0")
    }
  })


  it("takes the focus nobody or a pressed button holds, so Escape leaves it, and a field's only when it asks", () => {
    const close = vi.fn()
    show(close)
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Comparison of/)
    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    expect(close).toHaveBeenCalledOnce()
    cleanup()

    const pressed = document.body.appendChild(document.createElement("button"))
    pressed.focus()
    show(close)
    expect(document.activeElement).not.toBe(pressed)
    pressed.remove()
    fireEvent.keyDown(screen.getByRole("button", { name: "Stop comparing" }), { key: "Escape" })
    expect(close).toHaveBeenCalledTimes(2)
    cleanup()

    const elsewhere = document.body.appendChild(document.createElement("input"))
    elsewhere.focus()
    show()
    expect(document.activeElement).toBe(elsewhere)
    cleanup()
    const side = { label: "a", content: "a" }
    render(<DocumentComparison left={side} right={{ ...side, label: "b" }} onClose={() => {}} choice={{ label: "Keep both", busy: false, onChoose: () => {} }} />)
    expect(document.activeElement).not.toBe(elsewhere)
    elsewhere.remove()
  })
})
