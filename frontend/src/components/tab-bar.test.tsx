// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TabBar } from "@/components/tab-bar"
import type { DocumentSession } from "@/types"

const documents = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"].map((name) => ({
  name: `${name}.md`,
  path: `/w/${name}.md`,
  content: "",
  version: "v1",
  dirty: false,
})) as DocumentSession[]

describe("TabBar", () => {
  afterEach(cleanup)

  it("brings the active tab into view, because the strip scrolls out of reach", async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    render(
      <TabBar documents={documents} activePath="/w/hotel.md" onActivate={() => {}} onClose={() => {}} />,
    )

    const selected = screen.getByRole("tab", { selected: true })
    await waitFor(() => expect(scrollIntoView.mock.instances).toContain(selected))
  })

  it("follows the selection when it moves to another tab", async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const view = render(
      <TabBar documents={documents} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    scrollIntoView.mockClear()

    view.rerender(
      <TabBar documents={documents} activePath="/w/hotel.md" onActivate={() => {}} onClose={() => {}} />,
    )

    await waitFor(() => expect(scrollIntoView.mock.instances).toContain(screen.getByRole("tab", { selected: true })))
  })
})
