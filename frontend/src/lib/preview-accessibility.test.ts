// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { annotatePreviewAccessibility } from "@/lib/preview-accessibility"

describe("formatted preview accessibility", () => {
  it("makes a table keyboard-scrollable and names the affordance", () => {
    const root = document.createElement("div")
    root.innerHTML = "<table><tbody><tr><td>value</td></tr></tbody></table>"

    annotatePreviewAccessibility(root)

    const table = root.querySelector("table")!
    expect(table.tabIndex).toBe(0)
    expect(table.getAttribute("aria-label")).toMatch(/arrow keys/i)
  })

  /** A task item used to be labelled here, because the renderer of the day marked
      its state with an attribute only a stylesheet could see and a screen reader
      was told nothing. It is a real disabled checkbox now and reports its own
      state, so labelling the item as well would say it twice - once from the
      label and once from the control inside it. */
  it("leaves a task item alone, because its checkbox speaks for itself", () => {
    const root = document.createElement("div")
    root.innerHTML = '<ul><li><input type="checkbox" checked disabled>Write tests</li></ul>'

    annotatePreviewAccessibility(root)

    const item = root.querySelector("li")!
    expect(item.getAttribute("aria-label")).toBeNull()
    expect(root.querySelector<HTMLInputElement>("input")!.checked).toBe(true)
    expect(item.textContent).toBe("Write tests")
  })
})
