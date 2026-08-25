// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useTheme } from "@/hooks/use-theme"

type Listener = (event: { matches: boolean }) => void

/** The system preference is read once while rendering and the listener that
    watches it is attached after paint. Anything that changes in between fires no
    event and is never re-read, so the window can sit on a stale theme until the
    next change - which for a preference that flips on a schedule can be hours. */
function installMatchMedia(initial: boolean) {
  const listeners = new Set<Listener>()
  const query = {
    get matches() { return query.current },
    current: initial,
    addEventListener: (_type: string, listener: Listener) => { listeners.add(listener) },
    removeEventListener: (_type: string, listener: Listener) => { listeners.delete(listener) },
  }
  vi.stubGlobal("matchMedia", () => query)
  return {
    query,
    /** Change the preference without telling anybody, the way it changes before
        a listener exists. */
    changeSilently(next: boolean) { query.current = next },
    emit(next: boolean) {
      query.current = next
      for (const listener of listeners) listener({ matches: next })
    },
  }
}

describe("the theme", () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => { vi.unstubAllGlobals(); document.documentElement.className = "" })

  it("re-reads the preference when the window comes back", () => {
    const media = installMatchMedia(false)
    const view = renderHook(() => useTheme())
    expect(view.result.current.theme).toBe("light")

    // macOS switches appearance on a schedule. A change event that arrives while
    // this window is hidden or throttled is simply gone, and nothing reads the
    // preference again, so the theme stays wrong until the next change - which
    // can be the next sunrise.
    media.changeSilently(true)
    act(() => { document.dispatchEvent(new Event("visibilitychange")) })

    expect(view.result.current.theme).toBe("dark")
  })

  it("re-reads it on focus too, for a window that was never hidden", () => {
    const media = installMatchMedia(false)
    const view = renderHook(() => useTheme())

    media.changeSilently(true)
    act(() => { window.dispatchEvent(new Event("focus")) })

    expect(view.result.current.theme).toBe("dark")
  })

  it("still follows a change that does fire", () => {
    const media = installMatchMedia(false)
    const view = renderHook(() => useTheme())

    act(() => media.emit(true))

    expect(view.result.current.theme).toBe("dark")
  })

  it("ignores the system preference once a theme is chosen", () => {
    const media = installMatchMedia(false)
    const view = renderHook(() => useTheme())
    act(() => view.result.current.cycleTheme())
    expect(view.result.current.mode).toBe("light")

    act(() => media.emit(true))

    expect(view.result.current.theme).toBe("light")
  })
})

describe("softer contrast", () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.className = ""
    installMatchMedia(false)
  })

  /** Its own axis rather than two more entries on the theme list: the strongest
      finding on reading comfort is that a screen should sit near the brightness
      of the room, which following the system does. One list would make the reader
      choose between softer and matching the room. */
  it("applies on top of whichever theme is on, and is remembered", () => {
    const view = renderHook(() => useTheme())

    act(() => view.result.current.setComfort("soft"))

    expect(document.documentElement.classList.contains("comfort-soft")).toBe(true)
    expect(localStorage.getItem("mdwn.comfort")).toBe("soft")

    act(() => view.result.current.setThemeMode("dark"))

    expect(document.documentElement.classList.contains("dark")).toBe(true)
    expect(document.documentElement.classList.contains("comfort-soft")).toBe(true)
  })

  it("leaves nothing behind when it is turned off", () => {
    const view = renderHook(() => useTheme())
    act(() => view.result.current.setComfort("soft"))

    act(() => view.result.current.setComfort("normal"))

    expect(document.documentElement.classList.contains("comfort-soft")).toBe(false)
    expect(localStorage.getItem("mdwn.comfort")).toBeNull()
  })
})
