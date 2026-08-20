// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { openExternally } = vi.hoisted(() => ({ openExternally: vi.fn() }))
vi.mock("../../wailsjs/runtime/runtime", () => ({ BrowserOpenURL: openExternally }))

import { MarkdownEditor } from "@/components/markdown-editor"

/** The preview renders real anchors, and a WebView follows them in place: one
    click on a link inside your own note replaced the whole app with that web
    page. There is no back button on the native window, and every open document
    - including edits still only in memory - went with it. The app is not
    closing, so the quit guard never runs either. */
describe("a link in the formatted preview", () => {
  beforeEach(() => openExternally.mockClear())
  afterEach(cleanup)

  it("opens in the browser instead of navigating the app", async () => {
    const view = render(<MarkdownEditor content="[site](https://example.com)" onChange={() => {}} mode="formatted" />)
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
    const view = render(<MarkdownEditor content="placeholder" onChange={() => {}} mode="formatted" />)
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
})
