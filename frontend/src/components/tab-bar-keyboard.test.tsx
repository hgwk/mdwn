// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TabBar } from "@/components/tab-bar"
import { documents, installAnimationFrameMock, installScrollMock, putBack } from "@/components/tab-bar.test-support"

afterEach(putBack)

describe("the tab bar from the keyboard", () => {
  it("activates and focuses tabs with arrows, Home, and End", () => {
    installAnimationFrameMock()
    const onActivate = vi.fn()

    function ControlledTabs() {
      const [activePath, setActivePath] = useState("/w/bravo.md")
      return (
        <TabBar onMove={() => {}}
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

  /** Arrow keys moved the selection but the keyboard only got one step: opening
      the next document remounts the editor, and CodeMirror focuses itself on
      mount, so focus left the tablist and every press after the first went to
      the editor instead. Reproduced in the running app - three ArrowRights, one
      tab moved. The tab strip has to take its focus back once layout settles. */
  /** Duplicating from the tab strip opens the copy and makes it the active tab, and
      focus stayed on the tab it was on - now tabIndex -1, so Tab left the strip and
      ArrowRight stepped from a tab the reader was no longer looking at, switching
      the document away from the copy they had just made. Measured in the running
      app: selected "anchor copy", focus on "anchor", ArrowRight landed on
      "unclosed". */
  it("follows a selection that changes under the focused tab", () => {
    const frames = installAnimationFrameMock()
    installScrollMock()
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    screen.getAllByRole("tab")[0].focus()

    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.request.mock.calls.forEach((_call, index) => frames.run(index + 1))

    expect(document.activeElement).toBe(screen.getAllByRole("tab")[2])
  })

  // Opening a document from the tree should leave the reader in the editor, which
  // is why they asked for it. Only focus already in the strip is followed.
  it("leaves focus alone when it is not on a tab", () => {
    const frames = installAnimationFrameMock()
    installScrollMock()
    const elsewhere = document.createElement("button")
    document.body.appendChild(elsewhere)
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    elsewhere.focus()

    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.request.mock.calls.forEach((_call, index) => frames.run(index + 1))

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  it("keeps focus on the tab it moved to, even when something else takes it first", () => {
    const frames = installAnimationFrameMock()
    installScrollMock()
    const onActivate = vi.fn()
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={onActivate} onClose={() => {}} />,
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
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/bravo.md" onActivate={onActivate} onClose={() => {}} />,
    )
    frames.request.mock.calls.forEach((_call, index) => frames.run(index + 1))

    expect(document.activeElement).toBe(screen.getAllByRole("tab")[1])
    thief.remove()
  })

  it("leaves focus alone when the document was opened some other way", () => {
    const frames = installAnimationFrameMock()
    installScrollMock()
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )

    const elsewhere = document.createElement("button")
    document.body.appendChild(elsewhere)
    elsewhere.focus()

    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.request.mock.calls.forEach((_call, index) => frames.run(index + 1))

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  it("closes the focused tab from the keyboard, so the button need not be a stop", () => {
    installAnimationFrameMock()
    const onClose = vi.fn()
    render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/bravo.md" onActivate={() => {}} onClose={onClose} />,
    )

    const tab = screen.getByRole("tab", { selected: true })
    fireEvent.keyDown(tab, { key: "Delete" })
    expect(onClose).toHaveBeenCalledWith("/w/bravo.md")

    fireEvent.keyDown(tab, { key: "Backspace" })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
/** Measured in the running app: focus was on a tab, Delete closed it, and the
    active element was <body>. Two tabs were left and neither had the focus, so a
    reader closing several in a row had to tab in from the top of the window
    between each. The tree already answers this for a row that goes while it has
    the focus; the strip did not. */
describe("a tab closed from the keyboard", () => {
  afterEach(cleanup)

  it("hands the focus to the tab that took its place", () => {
    installScrollMock()
    const frames = installAnimationFrameMock()
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )
    const first = screen.getAllByRole("tab")[0]
    first.focus()

    fireEvent.keyDown(first, { key: "Delete" })
    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(1, 3)} activePath="/w/charlie.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.run(frames.request.mock.results.at(-1)!.value)

    expect(screen.getAllByRole("tab")[0]).toBe(document.activeElement)
  })

  it("hands it to the last tab when the last one went", () => {
    installScrollMock()
    const frames = installAnimationFrameMock()
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    const tabs = screen.getAllByRole("tab")
    tabs[2].focus()

    fireEvent.keyDown(tabs[2], { key: "Delete" })
    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(0, 2)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.run(frames.request.mock.results.at(-1)!.value)

    expect(document.activeElement).toBe(screen.getAllByRole("tab")[1])
  })

  /** Only when the close came from the keyboard and the focus actually dropped.
      Closing with the mouse leaves the reader wherever they were. */
  it("leaves the focus alone when a tab goes without a key press", () => {
    installScrollMock()
    const frames = installAnimationFrameMock()
    const outside = window.document.createElement("input")
    window.document.body.append(outside)
    const view = render(
      <TabBar onMove={() => {}} documents={documents.slice(0, 3)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    outside.focus()

    view.rerender(
      <TabBar onMove={() => {}} documents={documents.slice(0, 2)} activePath="/w/alpha.md" onActivate={() => {}} onClose={() => {}} />,
    )
    frames.run(frames.request.mock.results.at(-1)!.value)

    expect(document.activeElement).toBe(outside)
    outside.remove()
  })
})

