import { describe, expect, it } from "vitest"

import { withLineBreaksOf } from "@/lib/line-breaks"

describe("rewriting line breaks to the one a file uses", () => {
  it.each([
    ["newlines into carriage return newline", "one\ntwo\nthree", "\r\n", "one\r\ntwo\r\nthree"],
    ["carriage return newlines into newlines", "one\r\ntwo", "\n", "one\ntwo"],
    ["newlines into lone carriage returns", "one\ntwo", "\r", "one\rtwo"],
    ["a mixture into one kind", "one\r\ntwo\nthree\rfour", "\r\n", "one\r\ntwo\r\nthree\r\nfour"],
  ])("turns %s", (_label, text, separator, expected) => {
    expect(withLineBreaksOf(text, separator)).toBe(expected)
  })

  it("leaves text with no line breaks exactly as it is", () => {
    expect(withLineBreaksOf("just words", "\r\n")).toBe("just words")
  })

  /** Carriage return newline must not be read as two breaks and doubled. */
  it("does not double a carriage return newline", () => {
    expect(withLineBreaksOf("one\r\ntwo", "\r\n")).toBe("one\r\ntwo")
  })

  it("is unchanged by being applied twice", () => {
    const once = withLineBreaksOf("one\ntwo\r\nthree\rfour", "\r\n")

    expect(withLineBreaksOf(once, "\r\n")).toBe(once)
  })

  /** Only line breaks. The byte-fidelity tests next door name the characters
      that must survive an edit; a rule written with a broader class would take
      some of them with it. */
  it("keeps every other character, including ones that could be normalised", () => {
    const text = "\ufeffone two\u200bthree\n\ud55c\uae00"

    expect(withLineBreaksOf(text, "\r\n")).toBe("\ufeffone two\u200bthree\r\n\ud55c\uae00")
  })

  /** A separator that is not a line break at all would rewrite the document into
      nonsense, so the two callers pass state.lineBreak and nothing else. This
      pins that the rule itself does no validating - it is the callers' promise. */
  it("writes whatever separator it is given", () => {
    expect(withLineBreaksOf("one\ntwo", "|")).toBe("one|two")
  })
})
