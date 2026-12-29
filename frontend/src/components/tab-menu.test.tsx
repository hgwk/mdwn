// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const copied = vi.fn((_text: string) => Promise.resolve(true))
vi.mock("../../wailsjs/runtime/runtime", () => ({ ClipboardSetText: (text: string) => copied(text) }))

import { TabBar } from "@/components/tab-bar"
import { onReference } from "@/lib/copy-reference"
import type { DocumentSession } from "@/types"

const documents = ["alpha", "bravo", "charlie"].map((name) => ({
  name: `${name}.md`, path: `/w/${name}.md`, content: "", version: "v1", dirty: false,
})) as DocumentSession[]

describe("a tab's menu", () => {
  afterEach(cleanup)
  // jsdom lays nothing out, and the strip scrolls its active tab into view.
  Element.prototype.scrollIntoView ??= vi.fn()

  it("closes the other tabs together", async () => {
    const onClose = vi.fn((..._paths: string[]) => Promise.resolve())
    render(<TabBar onMove={() => {}} documents={documents} activePath="/w/bravo.md" onActivate={vi.fn()} onClose={onClose} />)

    fireEvent.contextMenu(screen.getByRole("tab", { name: /bravo/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close Others" }))

    await waitFor(() => expect(onClose.mock.calls).toEqual([["/w/alpha.md", "/w/charlie.md"]]))
  })

  it("closes the tabs to the right", async () => {
    const onClose = vi.fn((..._paths: string[]) => Promise.resolve())
    render(<TabBar onMove={() => {}} documents={documents} activePath="/w/alpha.md" onActivate={vi.fn()} onClose={onClose} />)

    fireEvent.contextMenu(screen.getByRole("tab", { name: /alpha/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close Tabs to the Right" }))

    await waitFor(() => expect(onClose.mock.calls).toEqual([["/w/bravo.md", "/w/charlie.md"]]))
  })

  it("copies where its document is, plainly and for an agent, and sends that", async () => {
    const reference = { copy: vi.fn(), send: vi.fn() }
    onReference(reference)
    render(<TabBar onMove={() => {}} documents={documents} activePath="/w/alpha.md" onActivate={vi.fn()} onClose={vi.fn()} />)

    fireEvent.contextMenu(screen.getByRole("tab", { name: /bravo/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy Path" }))
    fireEvent.contextMenu(screen.getByRole("tab", { name: /bravo/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy Reference for Agent" }))

    expect(copied).toHaveBeenCalledWith("/w/bravo.md")
    fireEvent.contextMenu(screen.getByRole("tab", { name: /bravo/ }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Send Reference to Terminal…" }))
    expect(reference.copy).toHaveBeenCalledWith("/w/bravo.md")
    expect(reference.send).toHaveBeenCalledExactlyOnceWith("/w/bravo.md")
  })
})
