import { describe, expect, it } from "vitest"

import { isSameOrDescendant, remapPath } from "@/lib/remap-path"

describe("remapPath", () => {
  it("updates a renamed file", () => {
    expect(remapPath("/notes/one.md", "/notes/one.md", "/notes/two.md", false)).toBe("/notes/two.md")
  })

  it("updates descendants of a renamed folder on both path styles", () => {
    expect(remapPath("/notes/drafts/one.md", "/notes/drafts", "/notes/archive", true)).toBe("/notes/archive/one.md")
    expect(remapPath("C:\\notes\\drafts\\one.md", "C:\\notes\\drafts", "C:\\notes\\archive", true)).toBe("C:\\notes\\archive\\one.md")
  })

  it("does not update a path with only a matching prefix", () => {
    expect(remapPath("/notes/drafts-old/one.md", "/notes/drafts", "/notes/archive", true)).toBe("/notes/drafts-old/one.md")
  })

  it("identifies descendants without matching sibling prefixes", () => {
    expect(isSameOrDescendant("/notes/drafts/one.md", "/notes/drafts")).toBe(true)
    expect(isSameOrDescendant("/notes/drafts-old/one.md", "/notes/drafts")).toBe(false)
  })
})
