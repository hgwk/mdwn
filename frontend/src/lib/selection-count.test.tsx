// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { announceSelection, useSelectionCount } from "@/lib/selection-count"

describe("the selection's count", () => {
  afterEach(() => { vi.useRealTimers() })

  it("is counted once the selection rests, and cleared when nothing is selected", () => {
    vi.useFakeTimers()
    const read = vi.fn(() => "two words")
    const view = renderHook(() => useSelectionCount())

    act(() => { announceSelection(() => "one"); announceSelection(read) })
    expect(view.result.current).toBeNull()
    act(() => { vi.advanceTimersByTime(150) })

    expect(view.result.current).toEqual({ words: 2, characters: 9 })
    expect(read).toHaveBeenCalledTimes(1)

    act(() => { announceSelection(null) })
    expect(view.result.current).toBeNull()
  })
})
