// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useCommandGuide } from "@/hooks/use-command-guide"

const hold = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }))
const press = (key: string, modifier: "Meta" | "Control") => window.dispatchEvent(new KeyboardEvent("keydown", { key, metaKey: modifier === "Meta", ctrlKey: modifier === "Control" }))

describe("the shortcut guide", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("appears while the modifier is held", () => {
    vi.useFakeTimers()
    const view = renderHook(() => useCommandGuide(true))

    act(() => { hold("Meta") })
    act(() => { vi.advanceTimersByTime(400) })

    expect(view.result.current).toBe(true)
  })

  it("goes away once a shortcut is committed", () => {
    vi.useFakeTimers()
    const view = renderHook(() => useCommandGuide(true))
    act(() => { hold("Meta") })
    act(() => { vi.advanceTimersByTime(400) })
    expect(view.result.current).toBe(true)

    // Cmd+O opens a native picker, and the webview may never see the keyup for
    // Meta. The guide must not outlive the gesture that summoned it.
    act(() => { press("o", "Meta") })

    expect(view.result.current).toBe(false)
  })

  it("uses Control off macOS and keeps the guide through modifier combinations", () => {
    vi.useFakeTimers()
    const view = renderHook(() => useCommandGuide(false))

    act(() => { hold("Control") })
    act(() => { vi.advanceTimersByTime(400) })
    expect(view.result.current).toBe(true)

    for (const key of ["Shift", "Alt", "Control", "Meta"]) {
      act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true })) })
      expect(view.result.current).toBe(true)
    }

    act(() => { press("s", "Control") })
    expect(view.result.current).toBe(false)
  })
})
