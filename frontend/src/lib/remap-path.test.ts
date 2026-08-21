import { describe, expect, it } from "vitest"

import {
  formatAbsolutePath,
  isSameOrDescendant,
  parseAbsolutePath,
  pathFlavor,
  pathName,
  relativePathSegments,
  remapPath,
  remapPathMap,
} from "@/lib/remap-path"

describe("remapPath", () => {
  it("updates a renamed file", () => {
    expect(remapPath("/notes/one.md", "/notes/one.md", "/notes/two.md", false)).toBe("/notes/two.md")
  })

  it("updates descendants of a renamed folder on both path styles", () => {
    expect(remapPath("/notes/drafts/one.md", "/notes/drafts", "/notes/archive", true)).toBe("/notes/archive/one.md")
    expect(remapPath("C:\\notes\\drafts\\one.md", "C:\\notes\\drafts", "C:\\notes\\archive", true)).toBe("C:\\notes\\archive\\one.md")
  })

  it("remaps Windows descendants case-insensitively", () => {
    expect(remapPath("c:\\NOTES\\drafts\\one.md", "C:\\notes\\Drafts", "C:\\notes\\Archive", true))
      .toBe("C:\\notes\\Archive\\one.md")
  })

  it("does not update a path with only a matching prefix", () => {
    expect(remapPath("/notes/drafts-old/one.md", "/notes/drafts", "/notes/archive", true)).toBe("/notes/drafts-old/one.md")
    expect(remapPath("/notes/team\\member/one.md", "/notes/team", "/notes/archive", true))
      .toBe("/notes/team\\member/one.md")
  })

  it("keeps the legacy fallback for relative paths", () => {
    expect(remapPath("notes/drafts/one.md", "notes/drafts", "notes/archive", true))
      .toBe("notes/archive/one.md")
  })

  it("remaps path-keyed session state in place", () => {
    const state = new Map([["/notes/drafts/one.md", 1], ["/notes/two.md", 2]])
    remapPathMap(state, "/notes/drafts", "/notes/archive", true)
    expect([...state]).toEqual([["/notes/archive/one.md", 1], ["/notes/two.md", 2]])
  })

  it("identifies descendants without matching sibling prefixes", () => {
    expect(isSameOrDescendant("/notes/drafts/one.md", "/notes/drafts")).toBe(true)
    expect(isSameOrDescendant("/notes/drafts-old/one.md", "/notes/drafts")).toBe(false)
    expect(isSameOrDescendant("/notes/../outside.md", "/notes")).toBe(false)
  })

  it("treats filesystem roots as parents", () => {
    expect(isSameOrDescendant("/one.md", "/")).toBe(true)
    expect(isSameOrDescendant("C:\\one.md", "C:\\")).toBe(true)
  })
})

describe("absolute path parts", () => {
  it("preserves a backslash inside a POSIX filename", () => {
    expect(pathFlavor("/notes/team\\name/one.md")).toBe("posix")
    expect(parseAbsolutePath("/notes/team\\name/one.md")?.segments).toEqual(["notes", "team\\name", "one.md"])
    expect(pathName("/notes/team\\name.md")).toBe("team\\name.md")
  })

  it("recognizes drive and UNC paths as Windows paths", () => {
    expect(pathFlavor("C:\\notes\\one.md")).toBe("windows")
    expect(pathFlavor("\\\\server\\share\\one.md")).toBe("windows")
    expect(parseAbsolutePath("\\\\server\\share\\folder\\one.md")?.segments).toEqual(["folder", "one.md"])
    expect(pathName("C:\\notes\\one.md")).toBe("one.md")
  })

  it("compares Windows anchors and segments case-insensitively", () => {
    expect(relativePathSegments("C:\\Notes", "c:\\notes\\Drafts\\one.md")).toEqual(["Drafts", "one.md"])
    expect(relativePathSegments("\\\\Server\\Share", "\\\\server\\share\\one.md")).toEqual(["one.md"])
  })

  it("formats drive roots without losing their separator", () => {
    const root = parseAbsolutePath("C:\\")
    expect(root && formatAbsolutePath(root, ["one.md"])).toBe("C:\\one.md")
  })
})
