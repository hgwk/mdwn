// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DOCUMENT_PANEL_ID, documentTabId, TabBar } from "@/components/tab-bar"
import type { DocumentSession } from "@/types"

const documents = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"].map(
  (name) => ({
    name: `${name}.md`,
    path: `/w/${name}.md`,
    content: "",
    version: "v1",
    dirty: false,
  }),
) as DocumentSession[]

const originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView")

function installScrollMock() {
  const scrollIntoView = vi.fn()
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
    writable: true,
  })
  return scrollIntoView
}

function installAnimationFrameMock() {
  let nextID = 0
  const callbacks = new Map<number, FrameRequestCallback>()
  const request = vi.fn((callback: FrameRequestCallback) => {
    const id = ++nextID
    callbacks.set(id, callback)
    return id
  })
  const cancel = vi.fn((id: number) => callbacks.delete(id))
  vi.stubGlobal("requestAnimationFrame", request)
  vi.stubGlobal("cancelAnimationFrame", cancel)
  return {
    cancel,
    request,
    run(id: number) {
      const callback = callbacks.get(id)
      callbacks.delete(id)
      callback?.(0)
    },
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  if (originalScrollIntoView) {
    Object.defineProperty(Element.prototype, "scrollIntoView", originalScrollIntoView)
  } else {
    delete (Element.prototype as { scrollIntoView?: Element["scrollIntoView"] }).scrollIntoView
  }
  vi.restoreAllMocks()
})

describe("TabBar", () => {
  it("labels the tablist and exposes one active tab linked to the editor panel", () => {
    installAnimationFrameMock()
    render(
      <TabBar documents={documents.slice(0, 3)} activePath="/w/bravo.md" onActivate={() => {}} onClose={() => {}} />,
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
      <TabBar documents={documents} activePath="/w/hotel.md" onActivate={() => {}} onClose={() => {}} />,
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
      <TabBar documents={documents.slice(0, 2)} activePath="/w/bravo.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.run(frames.request.mock.results[0].value)
    scrollIntoView.mockClear()

    view.rerender(
      <TabBar documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )

    expect(scrollIntoView).not.toHaveBeenCalled()
    frames.run(frames.request.mock.results[1].value)
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getByRole("tab", { name: "charlie" }))
  })

  it("cancels a pending reveal before scheduling one for a replacement selection", () => {
    const frames = installAnimationFrameMock()
    const scrollIntoView = installScrollMock()
    const view = render(
      <TabBar documents={documents} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    const firstFrame = frames.request.mock.results[0].value

    view.rerender(
      <TabBar documents={documents} activePath="/w/hotel.md" onActivate={() => {}} onClose={() => {}} />,
    )

    expect(frames.cancel).toHaveBeenCalledWith(firstFrame)
    frames.run(firstFrame)
    expect(scrollIntoView).not.toHaveBeenCalled()
    frames.run(frames.request.mock.results[1].value)
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getByRole("tab", { name: "hotel" }))
  })

  it("activates and focuses tabs with arrows, Home, and End", () => {
    installAnimationFrameMock()
    const onActivate = vi.fn()

    function ControlledTabs() {
      const [activePath, setActivePath] = useState("/w/bravo.md")
      return (
        <TabBar
          documents={documents.slice(0, 4)}
          activePath={activePath}
          onActivate={(path) => {
            onActivate(path)
            setActivePath(path)
          }}
          onClose={() => {}}
        />
      )
    }

    render(<ControlledTabs />)
    const selected = () => screen.getByRole("tab", { selected: true })
    selected().focus()

    expect(fireEvent.keyDown(selected(), { key: "ArrowRight" })).toBe(false)
    expect(selected().textContent).toBe("charlie")
    expect(document.activeElement).toBe(selected())
    fireEvent.keyDown(selected(), { key: "ArrowLeft" })
    expect(selected().textContent).toBe("bravo")
    fireEvent.keyDown(selected(), { key: "End" })
    expect(selected().textContent).toBe("delta")
    fireEvent.keyDown(selected(), { key: "ArrowRight" })
    expect(selected().textContent).toBe("alpha")
    fireEvent.keyDown(selected(), { key: "Home" })
    expect(selected().textContent).toBe("alpha")
    fireEvent.keyDown(selected(), { key: "ArrowLeft" })
    expect(selected().textContent).toBe("delta")
    expect(onActivate.mock.calls.map(([path]) => path)).toEqual([
      "/w/charlie.md",
      "/w/bravo.md",
      "/w/delta.md",
      "/w/alpha.md",
      "/w/alpha.md",
      "/w/delta.md",
    ])
    expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([-1, -1, -1, 0])
  })

  it("distinguishes two open documents that share a name", () => {
    const clashing = [
      { name: "risky.md", path: "/w/risky.md", content: "", version: "v1", dirty: false },
      { name: "risky.md", path: "/w/archive/risky.md", content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={clashing} activePath="/w/risky.md" onActivate={() => {}} onClose={() => {}} />)

    const labels = screen.getAllByRole("tab").map((tab) => tab.textContent)
    expect(new Set(labels).size).toBe(2)
    expect(labels).toContain("archive/risky")
  })

  it("gives every tab its full path to hover", () => {
    const single = [
      { name: "alpha.md", path: "/w/alpha.md", content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={single} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />)

    expect(screen.getByRole("tab", { selected: true }).title).toBe("/w/alpha.md")
  })
})
