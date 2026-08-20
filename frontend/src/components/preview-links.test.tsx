// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { openExternally } = vi.hoisted(() => ({ openExternally: vi.fn() }))
vi.mock("../../wailsjs/runtime/runtime", () => ({ BrowserOpenURL: openExternally }))

import { MarkdownEditor } from "@/components/markdown-editor"
import { OPEN_MARKDOWN_LINK_EVENT, type OpenMarkdownLinkDetail } from "@/lib/markdown-link"

/** The preview renders real anchors, and a WebView follows them in place: one
    click on a link inside your own note replaced the whole app with that web
    page. There is no back button on the native window, and every open document
    - including edits still only in memory - went with it. The app is not
    closing, so the quit guard never runs either. */
describe("a link in the formatted preview", () => {
  beforeEach(() => openExternally.mockClear())
  afterEach(cleanup)

  it("opens in the browser instead of navigating the app", async () => {
    const view = render(<MarkdownEditor documentPath="/w/preview-links-1.md" content="[site](https://example.com)" onChange={() => {}} mode="formatted" />)
    const anchor = await waitFor(() => {
      const found = view.container.querySelector("a")
      if (!found) throw new Error("no anchor yet")
      return found
    })

    const event = new MouseEvent("click", { bubbles: true, cancelable: true })
    anchor.dispatchEvent(event)

    expect(openExternally).toHaveBeenCalledWith("https://example.com/")
    expect(event.defaultPrevented).toBe(true)
  })

  it("refuses a scheme the operating system should never be handed", async () => {
    const view = render(<MarkdownEditor documentPath="/w/preview-links-2.md" content="placeholder" onChange={() => {}} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("placeholder"))

    const anchor = document.createElement("a")
    anchor.setAttribute("href", "file:///etc/passwd")
    anchor.textContent = "local"
    view.container.querySelector(".milkdown-editor")!.appendChild(anchor)

    const event = new MouseEvent("click", { bubbles: true, cancelable: true })
    anchor.dispatchEvent(event)

    expect(openExternally).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it.each([
    ["http://example.com/note", "http://example.com/note"],
    ["mailto:editor@example.com", "mailto:editor@example.com"],
  ])("opens the supported external URL %s", async (href, expected) => {
    const anchor = await renderLink(href)
    anchor.click()
    expect(openExternally).toHaveBeenCalledWith(expected)
  })

  it.each(["../plans/next.md#scope", "notes/reference.markdown", "/index.md#top"])(
    "dispatches the relative Markdown link %s for workspace navigation",
    async (href) => {
      const received: OpenMarkdownLinkDetail[] = []
      const listener: EventListener = vi.fn((event) => {
        received.push((event as CustomEvent<OpenMarkdownLinkDetail>).detail)
      })
      window.addEventListener(OPEN_MARKDOWN_LINK_EVENT, listener, { once: true })
      const anchor = await renderLink(href)

      anchor.click()

      expect(listener).toHaveBeenCalledOnce()
      expect(received).toEqual([{ href }])
      expect(openExternally).not.toHaveBeenCalled()
    },
  )

  it("scrolls to a heading for a document fragment", async () => {
    const view = render(<MarkdownEditor documentPath="/w/preview-links-3.md" content={"[Jump](#target-heading)\n\n## Target heading"} onChange={() => {}} mode="formatted" />)
    const anchor = await waitFor(() => {
      const found = view.container.querySelector("a")
      if (!found) throw new Error("no anchor yet")
      return found
    })
    const heading = await waitFor(() => {
      const found = view.container.querySelector("h2") as HTMLElement | null
      if (!found) throw new Error("no heading yet")
      return found
    })
    heading.scrollIntoView = vi.fn()

    anchor.click()

    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: "start" })
    expect(openExternally).not.toHaveBeenCalled()
  })
})

async function renderLink(href: string): Promise<HTMLAnchorElement> {
  const view = render(<MarkdownEditor documentPath="/w/preview-links-3.md" content={`[link](${href})`} onChange={() => {}} mode="formatted" />)
  return waitFor(() => {
    const found = view.container.querySelector<HTMLAnchorElement>("a")
    if (!found) throw new Error("no anchor yet")
    return found
  })
}
