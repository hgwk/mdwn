// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useSidebarOpen } from "@/hooks/use-sidebar-open"

afterEach(() => localStorage.clear())

/** Every other view choice in app.tsx is remembered - the sidebar's own width,
    the settings width, the theme, the contrast, which view documents open in -
    and whether the reader wanted the sidebar at all was not. Hiding it to write
    and restarting brought it back. */
describe("remembering whether the sidebar is wanted", () => {
  it("starts shown when nothing has been stored", () => {
    const { result } = renderHook(() => useSidebarOpen())

    expect(result.current.open).toBe(true)
  })

  it("remembers that it was hidden", () => {
    const first = renderHook(() => useSidebarOpen())
    act(() => first.result.current.toggle())
    first.unmount()

    const second = renderHook(() => useSidebarOpen())

    expect(second.result.current.open).toBe(false)
  })

  it("comes back shown once it is shown again", () => {
    const first = renderHook(() => useSidebarOpen())
    act(() => first.result.current.toggle())
    act(() => first.result.current.toggle())
    first.unmount()

    expect(renderHook(() => useSidebarOpen()).result.current.open).toBe(true)
  })

  it("shows the sidebar when the stored value is nonsense", () => {
    localStorage.setItem("mdwn.sidebar-open", "{\"corrupt\":true}")

    expect(renderHook(() => useSidebarOpen()).result.current.open).toBe(true)
  })
})
