// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useCommandGuide } from "@/hooks/use-command-guide"

const hold = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Meta" }))
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key, metaKey: true }))

describe("the shortcut guide", () => {
  afterEach(() => vi.useRealTimers())

  it("appears while the modifier is held", () => {
    vi.useFakeTimers()
    const view = renderHook(() => useCommandGuide())

    act(() => { hold() })
    act(() => { vi.advanceTimersByTime(400) })

    expect(view.result.current).toBe(true)
  })

  it("goes away once a shortcut is committed", () => {
    vi.useFakeTimers()
    const view = renderHook(() => useCommandGuide())
    act(() => { hold() })
    act(() => { vi.advanceTimersByTime(400) })
    expect(view.result.current).toBe(true)

    // Cmd+O opens a native picker, and the webview may never see the keyup for
    // Meta. The guide must not outlive the gesture that summoned it.
    act(() => { press("o") })

    expect(view.result.current).toBe(false)
  })
})
