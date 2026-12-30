// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { PaneResizeHandle } from "@/components/pane-resize-handle"

const range = { minimum: 100, maximum: 400 }

function show(edge: "start" | "end", onResizeBy = vi.fn()) {
  render(
    <PaneResizeHandle
      label="Resize it" edge={edge} width={200} range={range}
      onPointerDown={() => undefined} onResizeBy={onResizeBy} onReset={() => {}}
    />,
  )
  return { handle: screen.getByRole("separator"), onResizeBy }
}

afterEach(cleanup)

/** One control for both panes. The keys have to mean the same thing on each -
    an arrow towards the middle of the window widens whichever pane the handle
    belongs to - and that is the half a second copy would get backwards. */
describe("a pane's resize handle", () => {
  it("widens a start-edge pane with the arrow pointing away from its edge", () => {
    const { handle, onResizeBy } = show("start")

    fireEvent.keyDown(handle, { key: "ArrowRight" })

    expect(onResizeBy).toHaveBeenCalledWith(12)
  })

  it("widens an end-edge pane with the arrow pointing away from its edge", () => {
    const { handle, onResizeBy } = show("end")

    fireEvent.keyDown(handle, { key: "ArrowLeft" })

    expect(onResizeBy).toHaveBeenCalledWith(12)
  })

  it.each([["start"], ["end"]] as const)("narrows a %s-edge pane with the other arrow", (edge) => {
    const { handle, onResizeBy } = show(edge)

    fireEvent.keyDown(handle, { key: edge === "start" ? "ArrowLeft" : "ArrowRight" })

    expect(onResizeBy).toHaveBeenCalledWith(-12)
  })

  // Home and End are what the tab strip and the tree already answer, so the
  // separator answers them too rather than being the one control that only creeps.
  it("jumps to each end of the range", () => {
    const { handle, onResizeBy } = show("start")

    fireEvent.keyDown(handle, { key: "Home" })
    expect(onResizeBy).toHaveBeenCalledWith(-100)

    fireEvent.keyDown(handle, { key: "End" })
    expect(onResizeBy).toHaveBeenCalledWith(200)
  })

  it("announces the range it is reporting a value from", () => {
    const { handle } = show("end")

    expect(handle.getAttribute("aria-valuenow")).toBe("200")
    expect(handle.getAttribute("aria-valuemin")).toBe("100")
    expect(handle.getAttribute("aria-valuemax")).toBe("400")
    expect(handle.getAttribute("aria-label")).toBe("Resize it")
  })
})
