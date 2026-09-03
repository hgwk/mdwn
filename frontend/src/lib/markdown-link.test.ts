// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import {
  isLocalMarkdownHref, openDocumentAtFragment, readerAskedForAFragment, resolveMarkdownLink, scrollMarkdownFragment,
} from "@/lib/markdown-link"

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

/** Measured in the running app on a link of the form other.md#target-heading:
    the document opened and the pane scrolled to 153 of a possible 1057, leaving
    the heading at 1200 - far below the view - and stayed there. The renderer
    fills the preview in pieces, so the observer that retries the scroll fired
    while the heading existed but the content above it had not arrived yet;
    scrollMarkdownFragment reported success because the element was found, and
    the retry stopped. Arriving is not the same as existing. */
describe("scrolling to a fragment", () => {
  const box = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as unknown as DOMRect

  function pane({ scrollTop = 0, scrollHeight = 2000, clientHeight = 600 } = {}) {
    const element = document.createElement("div")
    element.getBoundingClientRect = box(0, clientHeight)
    Object.defineProperty(element, "scrollTop", { value: scrollTop, writable: true })
    Object.defineProperty(element, "scrollHeight", { value: scrollHeight })
    Object.defineProperty(element, "clientHeight", { value: clientHeight })
    return element
  }

  function heading(host: HTMLElement, top: number) {
    const element = document.createElement("h2")
    element.id = "target-heading"
    element.getBoundingClientRect = box(top, top + 30)
    element.scrollIntoView = () => {}
    host.append(element)
    return element
  }

  it("does not claim success while the target is still below the view", () => {
    const host = pane()
    heading(host, 1200)

    expect(scrollMarkdownFragment(host, "target-heading")).toBe(false)
  })

  it("claims success once the target is where the reader can see it", () => {
    const host = pane()
    heading(host, 120)

    expect(scrollMarkdownFragment(host, "target-heading")).toBe(true)
  })

  it("claims success when the pane cannot scroll any closer", () => {
    const host = pane({ scrollTop: 1400, scrollHeight: 2000, clientHeight: 600 })
    heading(host, 1200)

    expect(scrollMarkdownFragment(host, "target-heading")).toBe(true)
  })

  it("still reports nothing to scroll to when the fragment is not there", () => {
    expect(scrollMarkdownFragment(pane(), "no-such-heading")).toBe(false)
  })
})

/** The link hook and the preview are strangers: one opens a document, the other
    decides a frame later what to do about its remembered place. Measured in the
    app before this existed, on other.md#target-heading: the pane scrolled to the
    heading, the scroll handler wrote that position down while the preview was
    still filling in, and the restore then pulled the reader back to the first
    paragraph. */
describe("announcing that a link asked for a fragment", () => {
  it("is not set until a fragment is asked for", () => {
    expect(readerAskedForAFragment()).toBe(false)
  })

  it("is read once and then forgotten", () => {
    openDocumentAtFragment()

    expect(readerAskedForAFragment()).toBe(true)
    expect(readerAskedForAFragment()).toBe(false)
  })
})
