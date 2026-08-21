import { describe, expect, it } from "vitest"

import { shortenName, shortenPath, summarizeNames } from "@/lib/display-name"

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

/** A document's name is a workspace-relative path now, so the identifying part is
    the end. Measured in the running app: a document 120/120/200 characters deep
    made the read-only banner 515 characters over four lines, pushing the editor
    down 77px. Keeping the head would have thrown away the file name. */
describe("shortenPath", () => {
  it("leaves an ordinary path alone", () => {
    expect(shortenPath("notes/daily.md")).toBe("notes/daily.md")
  })

  it("keeps the end of a path too long to show", () => {
    const long = "f".repeat(120) + "/" + "g".repeat(120) + "/" + "d".repeat(200) + ".md"
    const shortened = shortenPath(long)
    expect([...shortened].length).toBeLessThanOrEqual(52)
    expect(shortened.startsWith("…")).toBe(true)
    expect(shortened.endsWith(".md")).toBe(true)
  })

  it("counts characters, not bytes", () => {
    const shortened = shortenPath("상시운영/" + "가".repeat(200) + ".md")
    expect([...shortened].length).toBeLessThanOrEqual(52)
    expect(shortened.endsWith(".md")).toBe(true)
  })

  it("handles an empty path without inventing one", () => {
    expect(shortenPath("")).toBe("")
  })
})

describe("summarizeNames", () => {
  it("keeps a short list intact", () => {
    expect(summarizeNames(["one.md", "two.md"])).toBe("one.md, two.md")
  })

  it("bounds both long names and a long list", () => {
    expect(summarizeNames(["a".repeat(200), "two.md", "three.md", "four.md", "five.md"]))
      .toMatch(/^a+…, two\.md, three\.md, and 2 more$/)
  })
})
