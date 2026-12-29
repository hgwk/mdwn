// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { outlineWidth, useOutlineOpen } from "@/hooks/use-outline-open"

const wide = 1280
const panes = (room: number, sidebar = 260, settings = 0) => ({ room, sidebar, settings })

describe("the outline pane", () => {
  afterEach(() => { cleanup(); localStorage.clear() })

  it("is hidden until asked for, and remembered from then on", () => {
    const first = renderHook(() => useOutlineOpen(panes(wide), vi.fn()))
    expect(first.result.current.shown).toBe(false)

    act(() => first.result.current.toggle())
    expect(first.result.current.shown).toBe(true)

    const later = renderHook(() => useOutlineOpen(panes(wide), vi.fn()))
    expect(later.result.current.shown).toBe(true)
    act(() => later.result.current.toggle())
    expect(renderHook(() => useOutlineOpen(panes(wide), vi.fn())).result.current.shown).toBe(false)
  })

  it("gives its room back to the text in a narrow window, and returns with the room", () => {
    localStorage.setItem("mdwn.outline-open", "shown")
    const view = renderHook((room: number) => useOutlineOpen(panes(room), vi.fn()), { initialProps: wide })
    view.rerender(760)
    expect(view.result.current.shown).toBe(false)
    view.rerender(wide)
    expect(view.result.current.shown).toBe(true)
  })

  it("stands aside for the settings where both do not fit", () => {
    localStorage.setItem("mdwn.outline-open", "shown")
    const room = 260 + outlineWidth + 460
    expect(renderHook(() => useOutlineOpen(panes(room), vi.fn())).result.current.shown).toBe(true)
    expect(renderHook(() => useOutlineOpen(panes(room, 260, 288), vi.fn())).result.current.shown).toBe(false)
    expect(renderHook(() => useOutlineOpen(panes(room + 288, 260, 288), vi.fn())).result.current.shown).toBe(true)
  })

  it("says why nothing appeared, and stays asked for", () => {
    const noRoom = vi.fn()
    const view = renderHook((room: number) => useOutlineOpen(panes(room), noRoom), { initialProps: 760 })
    act(() => view.result.current.toggle())
    act(() => view.result.current.toggle())
    expect(noRoom).toHaveBeenCalledTimes(2)
    view.rerender(wide)
    expect(view.result.current.shown).toBe(true)
  })
})
