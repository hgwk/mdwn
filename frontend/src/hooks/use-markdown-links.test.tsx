// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { PREVIEW_PANE_CLASS } from "@/editor/preview-markup"
import { useMarkdownLinks } from "@/hooks/use-markdown-links"
import { OPEN_MARKDOWN_LINK_EVENT } from "@/lib/markdown-link"

describe("useMarkdownLinks", () => {
  afterEach(() => {
    cleanup()
    document.querySelectorAll(".mdwn-preview-pane").forEach((element) => element.remove())
  })

  it("opens a relative Markdown document inside the workspace", () => {
    const openDocument = vi.fn(() => Promise.resolve())
    renderHook(() => useMarkdownLinks("/w", "/w/notes/current.md", openDocument))
    dispatchLink("../other.md")
    expect(openDocument).toHaveBeenCalledWith("/w/other.md")
  })

  it("refuses a relative link that escapes the workspace", () => {
    const openDocument = vi.fn(() => Promise.resolve())
    renderHook(() => useMarkdownLinks("/w", "/w/current.md", openDocument))
    dispatchLink("../outside.md")
    expect(openDocument).not.toHaveBeenCalled()
  })

  /** Measured in the app: clicking a link to a document above the workspace root
      did nothing and said nothing, while a link to a missing document beside it
      answered "nope.md is no longer in this workspace". The refusal was tested
      here already - openDocument is not called - and being refused quietly is
      what nobody had looked at. */
  it("says so when it refuses a link that escapes the workspace", () => {
    const openDocument = vi.fn(() => Promise.resolve())
    const refused = vi.fn()
    renderHook(() => useMarkdownLinks("/w", "/w/current.md", openDocument, refused))

    dispatchLink("../outside.md")

    expect(openDocument).not.toHaveBeenCalled()
    expect(refused).toHaveBeenCalledTimes(1)
    expect(refused.mock.calls[0][0]).toContain("../outside.md")
  })

  it("says nothing when the link is one it follows", () => {
    const refused = vi.fn()
    renderHook(() => useMarkdownLinks("/w", "/w/notes/current.md", vi.fn(() => Promise.resolve()), refused))

    dispatchLink("../other.md")

    expect(refused).not.toHaveBeenCalled()
  })

  it.each(["javascript:payload.md", "%6aavascript:payload.md", "%5C%5Cserver%5Cshare%5Cnote.md"])(
    "refuses a spoofed unsafe link event %s",
    (href) => {
      const openDocument = vi.fn(() => Promise.resolve())
      renderHook(() => useMarkdownLinks("/w", "/w/current.md", openDocument))
      dispatchLink(href)
      expect(openDocument).not.toHaveBeenCalled()
    },
  )

  it("scrolls a same-document Markdown link to its fragment", async () => {
    const openDocument = vi.fn(() => Promise.resolve())
    const heading = appendPreviewHeading("Part")
    renderHook(() => useMarkdownLinks("/w", "/w/current.md", openDocument))

    dispatchLink("current.md#part")

    await waitFor(() => expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: "start" }))
    expect(openDocument).toHaveBeenCalledWith("/w/current.md")
  })

  it("waits for a cross-document preview before scrolling its fragment", async () => {
    const openDocument = vi.fn(() => Promise.resolve())
    const view = renderHook(
      ({ activePath }) => useMarkdownLinks("/w", activePath, openDocument),
      { initialProps: { activePath: "/w/current.md" } },
    )

    dispatchLink("other.md#target-heading")
    view.rerender({ activePath: "/w/other.md" })
    await act(async () => {
      await Promise.resolve()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
    const heading = appendPreviewHeading("Target heading")

    await waitFor(() => expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: "start" }))
  })

  it("uses the latest workspace and callback without leaking another listener", () => {
    const firstOpen = vi.fn(() => Promise.resolve())
    const secondOpen = vi.fn(() => Promise.resolve())
    const view = renderHook(
      ({ workspace, active, open }) => useMarkdownLinks(workspace, active, open),
      { initialProps: { workspace: "/old", active: "/old/current.md", open: firstOpen } },
    )
    view.rerender({ workspace: "/new", active: "/new/current.md", open: secondOpen })

    dispatchLink("other.md")

    expect(firstOpen).not.toHaveBeenCalled()
    expect(secondOpen).toHaveBeenCalledOnce()
    expect(secondOpen).toHaveBeenCalledWith("/new/other.md")
  })

  it("removes its window listener when unmounted", () => {
    const openDocument = vi.fn(() => Promise.resolve())
    const view = renderHook(() => useMarkdownLinks("/w", "/w/current.md", openDocument))
    view.unmount()

    dispatchLink("other.md")

    expect(openDocument).not.toHaveBeenCalled()
  })
})

function dispatchLink(href: string) {
  act(() => window.dispatchEvent(new CustomEvent(OPEN_MARKDOWN_LINK_EVENT, { detail: { href } })))
}

function appendPreviewHeading(label: string) {
  const preview = document.createElement("div")
  preview.className = PREVIEW_PANE_CLASS
  const heading = document.createElement("h2")
  heading.textContent = label
  heading.scrollIntoView = vi.fn()
  preview.appendChild(heading)
  document.body.appendChild(preview)
  return heading
}
