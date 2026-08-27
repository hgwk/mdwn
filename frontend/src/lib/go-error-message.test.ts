// @vitest-environment node
import { describe, expect, it } from "vitest"

import { displayErrorMessage, rawErrorMessage, readGoQuotedName } from "@/lib/go-error-message"

/**
 * Go writes these with %q, so a name is quoted and anything awkward inside it is
 * escaped. Two readers want two different forms and only one of them was being
 * served.
 *
 * Measured in the running app on a document called `he said "hi".md`: trashing it
 * after it had gone from disk said
 *
 *     "he said \"hi\".md" is no longer in this workspace
 *
 * with the backslashes shown to the reader as though they were part of the
 * filename. A tab in a name came out as \t and a newline as \n. The tool for
 * undoing that was already here - it had only ever been pointed at classifying
 * the failure, never at showing it.
 */
describe("a message from the backend", () => {
  it("is shown with the name as the reader wrote it", () => {
    const cause = new Error('"he said \\"hi\\".md" is no longer in this workspace')

    expect(displayErrorMessage(cause)).toBe('"he said "hi".md" is no longer in this workspace')
  })

  it.each([
    ['"with\\ttab.md" is no longer in this workspace', '"with\ttab.md" is no longer in this workspace'],
    ['"two\\nlines.md" is no longer in this workspace', '"two\nlines.md" is no longer in this workspace'],
    ['"back\\\\slash.md" is no longer in this workspace', '"back\\slash.md" is no longer in this workspace'],
  ])("undoes the escaping in %s", (written, read) => {
    expect(displayErrorMessage(new Error(written))).toBe(read)
  })

  /** The classifiers read the escaped form, because readGoQuotedName is what
      knows how to undo it - hand them the readable one and a name with a quote in
      it ends early, taking the sentence after it with it. */
  it("is left escaped for whoever has to parse it", () => {
    const cause = new Error('"he said \\"hi\\".md" is no longer in this workspace')

    const raw = rawErrorMessage(cause)
    expect(raw).toContain('\\"hi\\"')
    expect(readGoQuotedName(raw)?.name).toBe('he said "hi".md')
  })

  /** Names appear in the middle of some of these, not only at the front. */
  it("reads every quoted run, not just the first", () => {
    const cause = new Error('cannot move "a\\tb.md" into "c\\td": no')

    expect(displayErrorMessage(cause)).toBe('cannot move "a\tb.md" into "c\td": no')
  })

  it("leaves a message with an unfinished quote alone", () => {
    expect(displayErrorMessage(new Error('a "b that never closes'))).toBe('a "b that never closes')
  })

  /** String(cause) on an Error already reads "Error: ...", which is the one
      prefix these strip. Writing it into the message as well double-prefixes and
      only one comes off - which is what a first draft of this test did. */
  it("drops the prefix Go's error type adds, once", () => {
    expect(displayErrorMessage(new Error("plain trouble"))).toBe("plain trouble")
    expect(rawErrorMessage(new Error("plain trouble"))).toBe("plain trouble")
  })
})
