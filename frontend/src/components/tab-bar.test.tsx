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

  it("uses the shortest unique ancestor when immediate parents also match", () => {
    const clashing = [
      { name: "risky.md", path: "/w/team/archive/risky.md", content: "", version: "v1", dirty: false },
      { name: "risky.md", path: "/w/other/archive/risky.md", content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={clashing} activePath={clashing[0].path} onActivate={() => {}} onClose={() => {}} />)

    expect(screen.getByRole("tab", { name: "team/archive/risky" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "other/archive/risky" })).toBeTruthy()
  })

  it("handles Windows separators while disambiguating nested documents", () => {
    const clashing = [
      { name: "risky.md", path: String.raw`C:\\w\\team\\archive\\risky.md`, content: "", version: "v1", dirty: false },
      { name: "risky.md", path: String.raw`C:\\w\\other\\archive\\risky.md`, content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={clashing} activePath={clashing[0].path} onActivate={() => {}} onClose={() => {}} />)

    expect(screen.getByRole("tab", { name: "team/archive/risky" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "other/archive/risky" })).toBeTruthy()
  })

  it("falls back to extensions when two formats share a stem and folder", () => {
    const clashing = [
      { name: "guide.md", path: "/w/guide.md", content: "", version: "v1", dirty: false },
      { name: "guide.markdown", path: "/w/guide.markdown", content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={clashing} activePath={clashing[0].path} onActivate={() => {}} onClose={() => {}} />)

    expect(screen.getByRole("tab", { name: "guide.md" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "guide.markdown" })).toBeTruthy()
  })

  it("gives duplicate close controls the same unique context as their tabs", () => {
    const clashing = [
      { name: "risky.md", path: "/w/team/risky.md", content: "", version: "v1", dirty: false },
      { name: "risky.md", path: "/w/other/risky.md", content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={clashing} activePath={clashing[0].path} onActivate={() => {}} onClose={() => {}} />)

    expect(screen.getByRole("button", { name: "Close team/risky" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Close other/risky" })).toBeTruthy()
  })

  it("gives every tab its full path to hover", () => {
    const single = [
      { name: "alpha.md", path: "/w/alpha.md", content: "", version: "v1", dirty: false },
    ] as DocumentSession[]

    render(<TabBar documents={single} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />)

    expect(screen.getByRole("tab", { selected: true }).title).toBe("/w/alpha.md")
  })

  /** Arrow keys moved the selection but the keyboard only got one step: opening
      the next document remounts the editor, and CodeMirror focuses itself on
      mount, so focus left the tablist and every press after the first went to
      the editor instead. Reproduced in the running app - three ArrowRights, one
      tab moved. The tab strip has to take its focus back once layout settles. */
  it("keeps focus on the tab it moved to, even when something else takes it first", () => {
    const frames = installAnimationFrameMock()
    installScrollMock()
    const onActivate = vi.fn()
    const view = render(
      <TabBar documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={onActivate} onClose={() => {}} />,
    )

    const tabs = screen.getAllByRole("tab")
    tabs[0].focus()
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" })
    expect(onActivate).toHaveBeenCalledWith("/w/bravo.md")

    // What the editor does the moment the new document mounts.
    const thief = document.createElement("button")
    document.body.appendChild(thief)
    thief.focus()
    expect(document.activeElement).toBe(thief)

    view.rerender(
      <TabBar documents={documents.slice(0, 3)} activePath="/w/bravo.md" onActivate={onActivate} onClose={() => {}} />,
    )
    frames.request.mock.calls.forEach((_call, index) => frames.run(index + 1))

    expect(document.activeElement).toBe(screen.getAllByRole("tab")[1])
    thief.remove()
  })

  it("leaves focus alone when the document was opened some other way", () => {
    const frames = installAnimationFrameMock()
    installScrollMock()
    const view = render(
      <TabBar documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )

    const elsewhere = document.createElement("button")
    document.body.appendChild(elsewhere)
    elsewhere.focus()

    view.rerender(
      <TabBar documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.request.mock.calls.forEach((_call, index) => frames.run(index + 1))

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })
})
