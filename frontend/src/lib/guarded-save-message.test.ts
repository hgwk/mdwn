import { describe, expect, it } from "vitest"

import { guardedSaveFailureMessage } from "@/lib/guarded-save-message"

/** Pressing Save in "Close without saving?" when the save cannot succeed puts
    this line in the strip under the banner that already reported the failure.
    Measured in the running app on a document in a folder the account cannot
    write, the strip read:

      “note.md” could not be saved.
      Cannot be written here: permission denied
      “note.md” could not be saved, so nothing was changed.

    the first and last lines saying the same thing. save-alert.tsx has a guard
    against exactly this and its comment says why it did not catch this one: it
    "only caught a detail that repeated the whole headline word for word, which
    no real message does". This one does, with a clause added.

    What the banner cannot say is that the action the reader asked for did not
    happen, so that is all this says. */
describe("what the guard says when the save it tried failed", () => {
  it("does not repeat the failure the banner already reported", () => {
    const message = guardedSaveFailureMessage(["note.md"])

    expect(message).not.toContain("could not be saved")
    expect(message).toContain("Nothing was changed.")
  })

  it("names the document that stopped the action", () => {
    expect(guardedSaveFailureMessage(["note.md"])).toBe("Nothing was changed. Left unsaved: note.md")
  })

  /** Which documents blocked it is the part the banner cannot carry: it reports
      one save issue, and closing a folder can be stopped by several. */
  it("names all of them when several blocked it", () => {
    expect(guardedSaveFailureMessage(["a.md", "b.md"]))
      .toBe("Nothing was changed. Left unsaved: a.md, b.md")
  })

  /** The old line joined every name with no bound at all, in a strip that has
      been made unbounded once before by a single name that was really a path -
      531 characters over five lines, pushing the editor down 97px. The prompt
      that lists the same documents already uses the bounded formatter. */
  it("bounds the list the way the prompt above it does", () => {
    const message = guardedSaveFailureMessage(
      ["one.md", "two.md", "three.md", "four.md", "five.md", "six.md"],
    )

    expect(message).toContain("and 3 more")
    expect(message.length).toBeLessThan(90)
  })

  it("bounds a single name long enough to fill the strip on its own", () => {
    const message = guardedSaveFailureMessage([`${"quarterly-planning-".repeat(12)}.md`])

    expect(message.length).toBeLessThan(120)
    expect(message).toContain("…")
  })

  /** Nothing to name and still worth saying: the action did not happen. */
  it("still says the action did not happen with no names to give", () => {
    expect(guardedSaveFailureMessage([])).toBe("Nothing was changed.")
  })

  /** These strips stay until dismissed, so the sentence cannot describe how
      things are. "Still unsaved: note.md" was on screen after the reader chose
      Discard and the document closed - measured in the running app - by which
      point it was neither open nor unsaved. */
  it("describes what happened rather than how things are", () => {
    const message = guardedSaveFailureMessage(["note.md"])

    expect(message).not.toContain("Still")
    expect(message).toContain("Left unsaved:")
  })
})
