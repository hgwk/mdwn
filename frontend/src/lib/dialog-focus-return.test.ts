// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { focusToReturnTo, watchFocusOutsideDialogs } from "@/lib/dialog-focus-return"

function element(tag: string, inside?: HTMLElement) {
  const node = document.createElement(tag)
  if (tag === "div") node.tabIndex = 0
  ;(inside ?? document.body).append(node)
  return node
}

afterEach(() => { document.body.innerHTML = "" })

/** Measured in the running app: the caret was in the document, a dialog opened
    and was dismissed, and the focus landed on the body - for every dialog MDWN
    has, whether a shortcut or a button opened it. Base UI is given somewhere to
    hand it back to instead. jsdom returns the focus on its own, so the failure
    only shows in a browser; what is checked here is the answer it will be given. */
describe("where a dialog hands the focus back to", () => {
  it("remembers the last thing focused outside a dialog", () => {
    watchFocusOutsideDialogs()
    const editor = element("div")

    editor.focus()

    expect(focusToReturnTo()).toBe(editor)
  })

  it("ignores focus moving about inside the dialog", () => {
    watchFocusOutsideDialogs()
    const editor = element("div")
    editor.focus()
    const dialog = element("div")
    dialog.setAttribute("role", "dialog")
    const field = element("input", dialog)

    field.focus()

    expect(focusToReturnTo()).toBe(editor)
  })

  it("offers nothing once what it remembered has gone from the page", () => {
    watchFocusOutsideDialogs()
    const doomed = element("div")
    doomed.focus()

    doomed.remove()

    expect(focusToReturnTo()).toBeNull()
  })

  // Installed once however many dialogs ask for it.
  it("watches with a single listener", () => {
    const before = element("div")
    watchFocusOutsideDialogs()
    watchFocusOutsideDialogs()
    watchFocusOutsideDialogs()
    before.focus()

    expect(focusToReturnTo()).toBe(before)
  })
})
