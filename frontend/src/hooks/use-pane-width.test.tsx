// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { usePaneWidth } from "@/hooks/use-pane-width"

function grab(clientX: number) {
  return { clientX, preventDefault: () => undefined } as unknown as React.PointerEvent
}

function dispatch(type: string, clientX: number) {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY: 300, pointerId: 1, isPrimary: true }))
}

const options = {
  storageKey: "mdwn.test-pane",
  range: { minimum: 100, maximum: 400 },
  defaultWidth: () => 200,
} as const

/** A pane against the right edge of the window grows as the pointer goes left,
    which is the opposite of one against the left edge. The gesture is otherwise
    the same, so the edge is what the two panes differ by rather than each having
    its own copy of the drag. */
describe("which way a pane grows", () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    document.body.style.cursor = ""
    document.body.style.userSelect = ""
  })

  it("grows a start-edge pane as the pointer moves right", () => {
    const { result } = renderHook(() => usePaneWidth({ ...options, edge: "start" }))

    act(() => result.current.beginResize(grab(500)))
    act(() => dispatch("pointermove", 540))

    expect(result.current.width).toBe(240)
  })

  it("grows an end-edge pane as the pointer moves left", () => {
    const { result } = renderHook(() => usePaneWidth({ ...options, edge: "end" }))

    act(() => result.current.beginResize(grab(500)))
    act(() => dispatch("pointermove", 460))

    expect(result.current.width).toBe(240)
  })

  it("remembers each pane under its own key", () => {
    const { result } = renderHook(() => usePaneWidth({ ...options, edge: "end" }))

    act(() => result.current.beginResize(grab(500)))
    act(() => dispatch("pointerup", 460))

    expect(localStorage.getItem("mdwn.test-pane")).toBe("240")
  })
})
