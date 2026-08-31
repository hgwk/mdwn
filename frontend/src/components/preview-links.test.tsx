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
    const view = render(<MarkdownEditor documentSession={1} content="[site](https://example.com)" onChange={() => {}} mode="formatted" />)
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

  // A middle click on a link fires auxclick, and click never fires at all, so
  // the guard above simply did not run for it - the one button that most people
  // press when they mean "open this somewhere else" was the button that let the
  // WebView follow the link in place.
  it("opens in the browser on a middle click too, rather than following the link", async () => {
    const view = render(<MarkdownEditor documentSession={1} content="[site](https://example.com)" onChange={() => {}} mode="formatted" />)
    const anchor = await waitFor(() => {
      const found = view.container.querySelector("a")
      if (!found) throw new Error("no anchor yet")
      return found
    })

    const event = new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 })
    anchor.dispatchEvent(event)

    expect(openExternally).toHaveBeenCalledWith("https://example.com/")
    expect(event.defaultPrevented).toBe(true)
  })

  // The right button raises auxclick as well, and it belongs to the context menu.
  it("leaves the right button to the context menu", async () => {
    const view = render(<MarkdownEditor documentSession={1} content="[site](https://example.com)" onChange={() => {}} mode="formatted" />)
    const anchor = await waitFor(() => {
      const found = view.container.querySelector("a")
      if (!found) throw new Error("no anchor yet")
      return found
    })

    anchor.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 2 }))

    expect(openExternally).not.toHaveBeenCalled()
  })

  it("refuses a scheme the operating system should never be handed", async () => {
    const view = render(<MarkdownEditor documentSession={1} content="placeholder" onChange={() => {}} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("placeholder"))

    const anchor = document.createElement("a")
    anchor.setAttribute("href", "file:///etc/passwd")
    anchor.textContent = "local"
    view.container.querySelector(".mdwn-preview-pane")!.appendChild(anchor)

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
    const view = render(<MarkdownEditor documentSession={1} content={"[Jump](#target-heading)\n\n## Target heading"} onChange={() => {}} mode="formatted" />)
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

  /** Every branch of the link handler calls preventDefault first and three of
      them then return without a word. Measured in the running app on a document
      of six links: a Markdown file that is not there answered "nowhere.md is no
      longer in this workspace", while a text file sitting beside the document
      and a file:// address each did nothing at all and said nothing. A refusal
      the reader cannot see reads as an app whose links are broken. */
  it("says so when it will not follow a link the operating system should never be handed", async () => {
    const refused: string[] = []
    const view = render(<MarkdownEditor documentSession={1} content="placeholder" onChange={() => {}} mode="formatted" onLinkRefused={(message) => refused.push(message)} />)
    await waitFor(() => expect(view.container.textContent).toContain("placeholder"))
    const anchor = document.createElement("a")
    anchor.setAttribute("href", "file:///etc/passwd")
    view.container.querySelector(".mdwn-preview-pane")!.appendChild(anchor)

    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))

    expect(refused).toEqual(["\u201Cfile:///etc/passwd\u201D is not a link MDWN opens: it follows Markdown documents in this workspace, web addresses and email addresses."])
  })

  it("says so when a link beside the document is not a Markdown document", async () => {
    const refused: string[] = []
    const view = render(<MarkdownEditor documentSession={1} content="[the spec](spec.txt)" onChange={() => {}} mode="formatted" onLinkRefused={(message) => refused.push(message)} />)
    const anchor = await waitFor(() => {
      const found = view.container.querySelector("a")
      if (!found) throw new Error("no anchor yet")
      return found
    })

    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))

    expect(refused).toEqual(["\u201Cspec.txt\u201D is not a link MDWN opens: it follows Markdown documents in this workspace, web addresses and email addresses."])
  })

  /** The links it does follow are not refusals, and saying so would put a
      failure on screen for something that worked. */
  it.each(["https://example.com", "notes/reference.md", "#a-heading"])(
    "says nothing about %s, which it does follow",
    async (href) => {
      const refused: string[] = []
      const view = render(<MarkdownEditor documentSession={1} content={`[link](${href})`} onChange={() => {}} mode="formatted" onLinkRefused={(message) => refused.push(message)} />)
      const anchor = await waitFor(() => {
        const found = view.container.querySelector("a")
        if (!found) throw new Error("no anchor yet")
        return found
      })

      anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))

      expect(refused).toEqual([])
    },
  )

  /** The banner this lands in has been made unbounded once before by a name that
      was really a path - 531 characters over five lines, pushing the editor down
      97px - and an href is written by whoever wrote the document. Bounded from
      the front, because the scheme at the start is what makes it refused. */
  it("keeps a very long link from taking the banner over with it", async () => {
    const refused: string[] = []
    const long = "ftp://example.com/" + "d".repeat(400) + "/report.pdf"
    const view = render(<MarkdownEditor documentSession={1} content="placeholder" onChange={() => {}} mode="formatted" onLinkRefused={(message) => refused.push(message)} />)
    await waitFor(() => expect(view.container.textContent).toContain("placeholder"))
    const anchor = document.createElement("a")
    anchor.setAttribute("href", long)
    view.container.querySelector(".mdwn-preview-pane")!.appendChild(anchor)

    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))

    expect(refused).toHaveLength(1)
    expect(refused[0].length).toBeLessThan(180)
    expect(refused[0]).toContain("\u201Cftp://example.com/dddd")
    expect(refused[0]).toContain("\u2026\u201D")
  })

  /** React rewrites a javascript: href into a fabricated URL of its own -
      "javascript:throw new Error('React has blocked a javascript: URL as a
      security precaution.')" - and the refusal above reads the href off the DOM.
      So a document containing [click me](javascript:...) told the reader:

        “javascript:throw new Error('React has blocked a …” is not a link MDWN
        opens: it follows Markdown documents in this workspace, web addresses and
        email addresses.

      naming React's internals as if they were the link in their file. Measured in
      the running app. The document's own href is kept beside the rendered one so
      the handler reads what the file says, whatever the framework does to the
      attribute it was given. */
  it("names the link the document wrote, not what React put in its place", async () => {
    const refused: string[] = []
    const view = render(<MarkdownEditor documentSession={1} content="[click me](javascript:danger())" onChange={() => {}} mode="formatted" onLinkRefused={(message) => refused.push(message)} />)
    const anchor = await waitFor(() => {
      const found = view.container.querySelector("a")
      if (!found) throw new Error("no anchor yet")
      return found
    })

    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))

    expect(refused).toEqual(["\u201Cjavascript:danger()\u201D is not a link MDWN opens: it follows Markdown documents in this workspace, web addresses and email addresses."])
    expect(refused[0]).not.toContain("React")
    expect(openExternally).not.toHaveBeenCalled()
  })

  /** And the ordinary links still come from the same place. */
  it.each(["https://example.com/page", "notes/reference.md", "#a-heading"])(
    "still reads %s from the document",
    async (href) => {
      const refused: string[] = []
      const view = render(<MarkdownEditor documentSession={1} content={`[link](${href})`} onChange={() => {}} mode="formatted" onLinkRefused={(message) => refused.push(message)} />)
      const anchor = await waitFor(() => {
        const found = view.container.querySelector("a")
        if (!found) throw new Error("no anchor yet")
        return found
      })

      anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))

      expect(refused).toEqual([])
    },
  )
})

async function renderLink(href: string): Promise<HTMLAnchorElement> {
  const view = render(<MarkdownEditor documentSession={1} content={`[link](${href})`} onChange={() => {}} mode="formatted" />)
  return waitFor(() => {
    const found = view.container.querySelector<HTMLAnchorElement>("a")
    if (!found) throw new Error("no anchor yet")
    return found
  })
}
