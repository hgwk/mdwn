// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { isLocalMarkdownHref, resolveMarkdownLink } from "@/lib/markdown-link"

describe("resolveMarkdownLink", () => {
  it("resolves encoded relative links and preserves fragments", () => {
    expect(resolveMarkdownLink("/w", "/w/notes/current.md", "../other%20note.md#part")).toEqual({
      path: "/w/other note.md",
      fragment: "part",
    })
  })

  it("supports Windows paths with Markdown separators", () => {
    expect(resolveMarkdownLink("C:\\w", "C:\\w\\notes\\current.md", "../other.md")).toEqual({
      path: "C:\\w\\other.md",
      fragment: null,
    })
  })

  it("refuses links outside the workspace", () => {
    expect(resolveMarkdownLink("/w", "/w/current.md", "../outside.md")).toBeNull()
  })

  it.each([
    ["/", "/current.md", "other.md", "/other.md"],
    ["C:\\", "C:\\current.md", "other.md", "C:\\other.md"],
  ])("resolves a link from the workspace root %s", (workspace, current, href, expected) => {
    expect(resolveMarkdownLink(workspace, current, href)?.path).toBe(expected)
  })

  it("treats a leading slash as workspace-root relative", () => {
    expect(resolveMarkdownLink("/workspace", "/workspace/notes/current.md", "/index.md#top")).toEqual({
      path: "/workspace/index.md",
      fragment: "top",
    })
  })

  it("does not mistake a POSIX backslash name for a Windows path", () => {
    expect(resolveMarkdownLink("/w/team\\name", "/w/team\\name/current.md", "other.md")?.path)
      .toBe("/w/team\\name/other.md")
  })

  it("recognizes encoded and workspace-root Markdown links, but not unsafe schemes", () => {
    expect(isLocalMarkdownHref("other%2Emd#part")).toBe(true)
    expect(isLocalMarkdownHref("/index.md")).toBe(true)
    expect(isLocalMarkdownHref("//example.com/index.md")).toBe(false)
    expect(isLocalMarkdownHref("javascript:payload.md")).toBe(false)
  })

  /** The cell this matrix implied and did not hold: encoded *and* unsafe. The
      four above are each caught by the check before the percent-decoding, so
      the second check after it - the one that stops a scheme or an authority
      arriving encoded - could be deleted with all 963 tests still passing.

      Removing it changes no outcome the reader sees today, which is why nothing
      noticed: every one of these is refused a second time by
      resolveMarkdownLink, as the case below pins "even when called directly".
      What it changes is which of the two refusals runs, and this is the first
      of the two layers. */
  it("is not fooled by a scheme or an authority that arrives encoded", () => {
    expect(isLocalMarkdownHref("javascript%3Aalert(1).md")).toBe(false)
    expect(isLocalMarkdownHref("%2F%2Fexample.com/x.md")).toBe(false)
    expect(isLocalMarkdownHref("HTTPS%3A%2F%2Fexample.com/x.md")).toBe(false)
    expect(isLocalMarkdownHref("file%3A%2F%2F%2Fetc/hosts.md")).toBe(false)
    // A relative path that only looks encoded is still a document.
    expect(isLocalMarkdownHref("notes%2Freal.md")).toBe(true)
  })

  it.each([
    "javascript:payload.md",
    "%6aavascript:payload.md",
    "%5C%5Cserver%5Cshare%5Cnote.md",
  ])("refuses a decoded scheme or UNC path even when called directly: %s", (href) => {
    expect(resolveMarkdownLink("/w", "/w/current.md", href)).toBeNull()
  })
})
