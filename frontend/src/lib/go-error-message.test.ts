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

describe("bounding the names a backend refusal carries", () => {
  // Measured from the real backend with a 200-character name. Every one of these
  // reached the alert strip whole: 234 to 305 characters on one line, while the
  // backend's own shortName bounds a name at 48 - but only in the sentences it
  // composes centrally, not these.
  const long = "n".repeat(200)
  const measured = [
    `"${long}.md" is not UTF-8 text, so MDWN cannot work with it without changing the file`,
    `"${long}-dir" is not what MDWN listed here, so nothing was changed. Open the folder again to refresh the list.`,
    `"${long}-dir" changed while Trash confirmation was open; nothing was moved`,
    `"${long}-dir" cannot be moved into itself`,
  ]

  it.each(measured)("bounds the name in %#", (message) => {
    const shown = displayErrorMessage(new Error(message))
    expect(shown).not.toContain("n".repeat(50))
    expect(shown).toContain("…")
  })

  it("bounds every name when a sentence carries two of them", () => {
    const shown = displayErrorMessage(
      new Error(`"${long}-dir" cannot be moved into "${long}-target", which is inside it`),
    )
    expect(shown.match(/…/g)).toHaveLength(2)
    expect(shown).not.toContain("n".repeat(50))
  })

  it("leaves a name that already fits alone", () => {
    const shown = displayErrorMessage(new Error(`"note.md" is no longer in this workspace`))
    expect(shown).toBe(`"note.md" is no longer in this workspace`)
  })

  it("still unescapes before measuring, so escapes do not count as glyphs", () => {
    const shown = displayErrorMessage(new Error(String.raw`"he said \"hi\".md" is no longer in this workspace`))
    expect(shown).toBe(`"he said "hi".md" is no longer in this workspace`)
  })

  /** The quotes this puts back are straight, and that is load-bearing rather
      than an oversight in a file whose other sentences all use curly ones.
      save-alert's reasonOnly runs readGoQuotedName over this very output to take
      the backend's leading name off a reason whose headline already named the
      document; its comment records what happens without that - one failure
      read as two, "“note.md” could not be saved. "note.md" cannot be written
      here." Tidying the two styles into agreement would put that back, so the
      relationship is pinned here rather than the character. */
  it("leaves the name in a form the reason-stripper can still find", () => {
    const shown = displayErrorMessage(new Error('"note.md" cannot be written here'))

    const quoted = readGoQuotedName(shown)
    expect(quoted?.name).toBe("note.md")
    expect(shown.slice(quoted!.end).trim()).toBe("cannot be written here")
  })

  it("does so for a name it had to shorten, which is where a rewrite would land", () => {
    const long = "w".repeat(80) + ".md"

    const shown = displayErrorMessage(new Error(`"${long}" cannot be written here`))

    const quoted = readGoQuotedName(shown)
    expect(quoted?.name.endsWith("\u2026")).toBe(true)
    expect(shown.slice(quoted!.end).trim()).toBe("cannot be written here")
  })
})

