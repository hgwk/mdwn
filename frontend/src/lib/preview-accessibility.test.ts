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

  it.each([
    ["false", "Incomplete task: Write tests"],
    ["true", "Completed task: Write tests"],
  ])("names the checked state %s without changing task text", (checked, expected) => {
    const root = document.createElement("div")
    root.innerHTML = `<ul><li data-item-type="task" data-checked="${checked}">Write tests</li></ul>`

    annotatePreviewAccessibility(root)

    const item = root.querySelector("li")!
    expect(item.getAttribute("aria-label")).toBe(expected)
    expect(item.textContent).toBe("Write tests")
  })
})
