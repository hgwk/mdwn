// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TabBar } from "@/components/tab-bar"
import type { DocumentSession } from "@/types"

const documents = ["alpha", "bravo", "charlie"].map((name) => ({
  name: `${name}.md`, path: `/w/${name}.md`, content: "", version: "v1", dirty: false,
})) as DocumentSession[]

describe("a tab's menu", () => {
  afterEach(cleanup)
  // jsdom lays nothing out, and the strip scrolls its active tab into view.
  Element.prototype.scrollIntoView ??= vi.fn()

  it("closes the other tabs one at a time, in order", async () => {
    const onClose = vi.fn((_path: string) => Promise.resolve())
    render(<TabBar documents={documents} activePath="/w/bravo.md" onActivate={vi.fn()} onClose={onClose} />)

    fireEvent.contextMenu(screen.getByRole("tab", { name: /bravo/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close Others" }))

    await waitFor(() => expect(onClose.mock.calls.map(([path]) => path)).toEqual(["/w/alpha.md", "/w/charlie.md"]))
  })

  it("closes the tabs to the right", async () => {
    const onClose = vi.fn((_path: string) => Promise.resolve())
    render(<TabBar documents={documents} activePath="/w/alpha.md" onActivate={vi.fn()} onClose={onClose} />)

    fireEvent.contextMenu(screen.getByRole("tab", { name: /alpha/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close Tabs to the Right" }))

    await waitFor(() => expect(onClose.mock.calls.map(([path]) => path)).toEqual(["/w/bravo.md", "/w/charlie.md"]))
  })
})
