// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DOCUMENT_PANEL_ID, documentTabId, TabBar } from "@/components/tab-bar"
import { documents, installAnimationFrameMock, installScrollMock, putBack } from "@/components/tab-bar.test-support"

afterEach(putBack)

describe("TabBar", () => {
  it("labels the tablist and exposes one active tab linked to the editor panel", () => {
    installAnimationFrameMock()
    render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/bravo.md" onActivate={() => {}} onClose={() => {}} />,
    )

    expect(screen.getByRole("tablist", { name: "Open documents" })).toBeTruthy()
    const tabs = screen.getAllByRole("tab")
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1])
    expect(tabs[1]).toHaveProperty("id", documentTabId("/w/bravo.md"))
    expect(tabs[1].getAttribute("aria-controls")).toBe(DOCUMENT_PANEL_ID)
    expect(screen.getByRole("tab", { selected: true })).toBe(tabs[1])
  })

  it("waits for layout before scrolling the direct active tab with nearest options", () => {
    const frames = installAnimationFrameMock()
    const scrollIntoView = installScrollMock()
    render(
      <TabBar onMove={() => {}} documents={documents} activePath="/w/hotel.md" onActivate={() => {}} onClose={() => {}} />,
    )

    expect(scrollIntoView).not.toHaveBeenCalled()
    const frameID = frames.request.mock.results[0].value
    frames.run(frameID)

    expect(scrollIntoView).toHaveBeenCalledOnce()
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getByRole("tab", { selected: true }))
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" })
  })

  it("reveals a newly appended active tab after React has mounted it", () => {
    const frames = installAnimationFrameMock()
    const scrollIntoView = installScrollMock()
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 2)} activePath="/w/bravo.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.run(frames.request.mock.results[0].value)
    scrollIntoView.mockClear()

    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )

    expect(scrollIntoView).not.toHaveBeenCalled()
    frames.run(frames.request.mock.results[1].value)
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getByRole("tab", { name: "charlie" }))
  })

  it("cancels a pending reveal before scheduling one for a replacement selection", () => {
    const frames = installAnimationFrameMock()
    const scrollIntoView = installScrollMock()
    const view = render(
      <TabBar onMove={() => {}} documents={documents} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    const firstFrame = frames.request.mock.results[0].value

    view.rerender(
      <TabBar onMove={() => {}} documents={documents} activePath="/w/hotel.md" onActivate={() => {}} onClose={() => {}} />,
    )

    expect(frames.cancel).toHaveBeenCalledWith(firstFrame)
    frames.run(firstFrame)
    expect(scrollIntoView).not.toHaveBeenCalled()
    frames.run(frames.request.mock.results[1].value)
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getByRole("tab", { name: "hotel" }))
  })

  /** The roving tabIndex covered the tabs but not their close buttons, so every
      open document added a tab stop. Measured in the running app with eight open:
      ten stops in the header, eight of them Close buttons. A tab and its close
      belong to one stop, the way the strip already treats the tabs. */
  it("keeps every close button out of the tab order", () => {
    installAnimationFrameMock()
    render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 4)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )

    const closers = screen.getAllByRole("button", { name: /^Close / })
    expect(closers).toHaveLength(4)
    expect(closers.map((button) => button.tabIndex)).toEqual([-1, -1, -1, -1])
  })
})
