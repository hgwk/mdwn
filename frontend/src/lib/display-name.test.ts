import { describe, expect, it } from "vitest"

import { shortenName } from "@/lib/display-name"

/** A name shown back to the reader is their own text and has no length. In the
    running app a 240 character name made the trash prompt's title run 1515px past
    the dialog and off the window, leaving neither Cancel nor Move to Trash on
    screen - measured as "0 of 2" buttons visible. The Go refusals already shorten
    a name for the same reason; this is that rule for the interface. */
describe("shortenName", () => {
  it("leaves an ordinary name alone", () => {
    expect(shortenName("readme.md")).toBe("readme.md")
    expect(shortenName("a".repeat(45) + ".md")).toBe("a".repeat(45) + ".md")
  })

  it("shortens a name too long to show, and says so", () => {
    const shortened = shortenName("a".repeat(240) + ".md")
    expect(shortened.length).toBeLessThanOrEqual(52)
    expect(shortened.endsWith("…")).toBe(true)
    expect(shortened.startsWith("aaaa")).toBe(true)
  })

  it("counts characters, not bytes, so a Korean name is not cut mid-glyph", () => {
    const korean = "가".repeat(200)
    const shortened = shortenName(korean)
    expect([...shortened].length).toBeLessThanOrEqual(52)
    expect([...shortened].every((glyph) => glyph === "가" || glyph === "…")).toBe(true)
  })

  it("handles an empty name without inventing one", () => {
    expect(shortenName("")).toBe("")
  })
})
