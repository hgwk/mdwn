// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useSidebarWidth } from "@/hooks/use-sidebar-width"

function pointerDownOnHandle(clientX: number) {
  return { clientX, preventDefault: () => undefined } as unknown as React.PointerEvent
}

function dispatch(type: string, clientX: number) {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY: 300, pointerId: 1, isPrimary: true }))
}

/** A resize gesture used to end only on pointerup. When the browser or the OS
    took the gesture away instead - a pointercancel - the move listener stayed
    attached and the body kept its drag styles: the sidebar then followed the
    mouse with no button held, the col-resize cursor was stuck over the whole
    window and text could not be selected, with nothing but a reload to fix it. */
describe("the sidebar resize gesture", () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    document.body.style.cursor = ""
    document.body.style.userSelect = ""
  })

  it("stops following the pointer when the gesture is cancelled", () => {
    const { result } = renderHook(() => useSidebarWidth())
    const started = result.current.width

    act(() => result.current.beginResize(pointerDownOnHandle(started)))
    act(() => dispatch("pointercancel", started))
    act(() => dispatch("pointermove", started - 60))

    expect(result.current.width).toBe(started)
  })

  it("puts the cursor and text selection back when the gesture is cancelled", () => {
    const { result } = renderHook(() => useSidebarWidth())

    act(() => result.current.beginResize(pointerDownOnHandle(result.current.width)))
    act(() => dispatch("pointercancel", result.current.width))

    expect(document.body.style.cursor).toBe("")
    expect(document.body.style.userSelect).toBe("")
  })

  it("still resizes and settles on a gesture that ends normally", () => {
    const { result } = renderHook(() => useSidebarWidth())
    const started = result.current.width

    act(() => result.current.beginResize(pointerDownOnHandle(started)))
    act(() => dispatch("pointermove", started + 40))
    expect(result.current.width).toBe(started + 40)

    act(() => dispatch("pointerup", started + 40))
    expect(result.current.width).toBe(started + 40)
    expect(localStorage.getItem("mdwn.sidebar-width")).toBe(String(started + 40))
    expect(document.body.style.cursor).toBe("")

    // And the finished gesture must not keep listening either.
    act(() => dispatch("pointermove", started - 60))
    expect(result.current.width).toBe(started + 40)
  })
})
