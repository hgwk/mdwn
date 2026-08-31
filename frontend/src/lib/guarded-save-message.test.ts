import { describe, expect, it } from "vitest"

import { actionBlockedMessage, actionBusyMessage, guardedSaveFailureMessage } from "@/lib/guarded-save-message"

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

/** Asking for a second guarded action while one is still waiting is refused by
    type, and the string that came with that type was a developer's note:
    "another action is awaiting confirmation or still running". Measured in the
    running app - a trash requested while "Close without saving?" was open put
    that sentence, lowercase and unpunctuated, in the trash confirmation itself,
    because the dialog shows displayErrorMessage(cause). The strip beside it said
    "Answer the open prompt before continuing." for the same event: two wordings
    for one refusal, one of them not in the app's voice.

    The thrower knows which of the two conditions it is; the reporter was
    guessing from whether a prompt happened to be on screen by the time it ran. */
describe("what the guard says when it is already busy", () => {
  it("speaks to the reader rather than to whoever wrote it", () => {
    for (const message of [actionBusyMessage(true), actionBusyMessage(false)]) {
      expect(message).not.toContain("awaiting confirmation")
      expect(message[0]).toBe(message[0].toUpperCase())
      expect(message.endsWith(".")).toBe(true)
    }
  })

  it("says which of the two things was in the way", () => {
    expect(actionBusyMessage(true))
      .toBe("Nothing was started while another prompt was waiting for an answer.")
    expect(actionBusyMessage(false))
      .toBe("Nothing was started while another action was still running.")
  })

  /** It lands in the strip that stays until dismissed, and the prompt it names
      is answered moments later. */
  it("describes what happened rather than how things are", () => {
    for (const message of [actionBusyMessage(true), actionBusyMessage(false)]) {
      expect(message).not.toMatch(/\b(is|are)\b/)
      expect(message).toContain("was")
    }
  })
})

/** The same fault as guardedSaveFailureMessage above, in the two siblings I fixed
    that one and did not sweep for. Measured in the running app.

    Duplicating a document whose save is failing:

      “note.md” could not be saved.
      Cannot be written here: permission denied
      “note.md” could not be saved, so it was not duplicated.

    Renaming a folder blocked by an unsaved document inside it:

      “sub/inner.md” could not be saved.
      Cannot be written here: permission denied
      “inner.md” could not be saved, so the requested rename did not happen.

    First line and last saying the same thing both times. Which documents blocked
    it is worth keeping - a blocker is often a different document from the one
    being renamed, and the banner reports one save issue - so that is what stays. */
describe("what is said when a save failure blocks an action", () => {
  it.each([
    ["rename", "Nothing was renamed."],
    ["move", "Nothing was moved."],
    ["duplicate", "Nothing was duplicated."],
  ] as const)("says the %s did not happen without restating the failure", (action, expected) => {
    const message = actionBlockedMessage(action, [])

    expect(message).not.toContain("could not be saved")
    expect(message).toBe(expected)
  })

  it("names the documents that blocked it", () => {
    expect(actionBlockedMessage("rename", ["inner.md"]))
      .toBe("Nothing was renamed. Left unsaved: inner.md")
    expect(actionBlockedMessage("move", ["a/x.md", "b/x.md"]))
      .toBe("Nothing was moved. Left unsaved: a/x.md, b/x.md")
  })

  /** Renaming a folder can be blocked by every unsaved document under it, and
      that list had no bound at all - the same second fault as the guard message,
      in the same strip that has been made unbounded once before. */
  it("bounds the list", () => {
    const message = actionBlockedMessage("rename", [
      "one.md", "two.md", "three.md", "four.md", "five.md", "six.md", "seven.md",
    ])

    expect(message).toContain("and 4 more")
    expect(message.length).toBeLessThan(80)
  })

  /** A label is the shortest suffix that tells two blockers apart, so what
      identifies it is the end. Shortening from the front would throw the file
      name away and keep the folders. */
  it("shortens a long label from the front, keeping the file name", () => {
    const deep = `${"folder/".repeat(12)}report.md`

    const message = actionBlockedMessage("move", [deep])

    expect(message).toContain("report.md")
    expect(message).toContain("\u2026")
  })
})
