import { describe, expect, it } from "vitest"

import { documentPathSegments } from "@/lib/document-path"

/** Nothing in the window said where the open document lives. The tab hides the
    suffix whenever its shorter label is unique and can truncate, so this footer
    is the stable place that shows the folder chain and real file name. */
describe("the document path", () => {
  it("lists the folders under the workspace and then the file itself", () => {
    expect(documentPathSegments("/w", "/w/notes/2026/daily.md")).toEqual(["notes", "2026", "daily.md"])
  })

  it("keeps the suffix the tree and the tab hide", () => {
    expect(documentPathSegments("/w", "/w/readme.markdown")).toEqual(["readme.markdown"])
  })

  it("shows just the file for a document at the root", () => {
    expect(documentPathSegments("/w", "/w/daily.md")).toEqual(["daily.md"])
  })

  it("drops the leading folders of a path too long to show, keeping the end", () => {
    const deep = "/w/a/b/c/d/e/f/note.md"
    expect(documentPathSegments("/w", deep, 4)).toEqual(["…", "d", "e", "f", "note.md"])
  })

  it("does not truncate a path that already fits", () => {
    expect(documentPathSegments("/w", "/w/a/b/note.md", 4)).toEqual(["a", "b", "note.md"])
  })

  it("says nothing for a document that is not in this workspace", () => {
    expect(documentPathSegments("/w", "/elsewhere/note.md")).toEqual([])
    expect(documentPathSegments("/w", "/workspace-other/note.md")).toEqual([])
  })

  it("says nothing when either path is missing", () => {
    expect(documentPathSegments("", "/w/note.md")).toEqual([])
    expect(documentPathSegments("/w", "")).toEqual([])
  })

  it("reads a Windows path the same way", () => {
    expect(documentPathSegments("C:\\w", "C:\\w\\notes\\daily.md")).toEqual(["notes", "daily.md"])
  })

  it("compares Windows roots without case sensitivity", () => {
    expect(documentPathSegments("C:\\Work", "c:\\work\\notes\\daily.md")).toEqual(["notes", "daily.md"])
  })

  it("keeps a backslash as part of a POSIX file name", () => {
    expect(documentPathSegments("/w", "/w/notes\\daily.md")).toEqual(["notes\\daily.md"])
  })

  it("ignores a trailing separator on the workspace", () => {
    expect(documentPathSegments("/w/", "/w/notes/daily.md")).toEqual(["notes", "daily.md"])
  })
})
