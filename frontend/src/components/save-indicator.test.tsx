// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { SaveIndicator } from "@/components/save-indicator"

afterEach(cleanup)

/**
 * The marker reports; it does not announce.
 *
 * It was a polite live region from the first commit and never revisited, so it
 * spoke on every autosave cycle. Measured in the running app by sampling it
 * through one pause in typing: "Saved", then "Edited", then "Saved" - twice
 * every few seconds, about something the reader just did and can read whenever
 * they want to.
 *
 * And it spoke a second time about failures that were already announced. On a
 * save that failed, the alert strip said “note.md” changed on disk since you
 * opened it, with the two ways out, in a role=alert - assertively, and with the
 * information. Then this said "Save failed" after it, which is the same news
 * with less of it.
 */
it("does not announce, in any of its states", () => {
  for (const state of ["Saved", "Edited", "Saving…", "Save failed"]) {
    const view = render(<SaveIndicator state={state} />)
    const announcing = [...view.container.querySelectorAll("[aria-live], [role=status], [role=alert]")]
    expect(announcing.map((node) => node.getAttribute("aria-live") ?? node.getAttribute("role"))).toEqual([])
    cleanup()
  }
})

/** Still readable, which is the whole job: a reader who wants to know navigates
    to it and it says so. */
it("still says which state it is in", () => {
  render(<SaveIndicator state="Save failed" />)

  expect(screen.getByText("Save failed")).toBeTruthy()
})
