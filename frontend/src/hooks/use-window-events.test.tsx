// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ ConsumeLaunchPath: vi.fn() }))
vi.mock("../../wailsjs/go/main/App", () => bindings)
const runtime = vi.hoisted(() => ({
  listeners: new Map<string, () => void>(), WindowToggleMaximise: vi.fn(), WindowUnminimise: vi.fn(), WindowShow: vi.fn(),
}))
vi.mock("../../wailsjs/runtime/runtime", () => ({
  ...runtime,
  EventsOn: (name: string, listener: () => void) => {
    runtime.listeners.set(name, listener)
    return () => runtime.listeners.delete(name)
  },
}))

import { useWindowEvents } from "@/hooks/use-window-events"

const waiting: string[] = []
beforeEach(() => {
  waiting.length = 0
  bindings.ConsumeLaunchPath.mockImplementation(async () => waiting.shift() ?? "")
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe("what the window is asked from outside", () => {
  it("opens every file handed over together, one after another", async () => {
    let going = 0
    let together = 0
    const opened: string[] = []
    const openFile = async (path: string) => {
      together = Math.max(together, ++going)
      await new Promise((resolve) => setTimeout(resolve, 5))
      going -= 1
      opened.push(path)
    }
    renderHook(() => useWindowEvents(openFile, async () => {}, false))
    waiting.push("/w/a.md", "/w/b.md", "/w/c.md")
    act(() => { for (let told = 0; told < 3; told += 1) runtime.listeners.get("mdwn:file-open")!() })
    await vi.waitFor(() => expect(opened).toEqual(["/w/a.md", "/w/b.md", "/w/c.md"]))
    expect(together).toBe(1)
  })

  it("brings the window out when it has a question about unsaved changes", () => {
    const { rerender } = renderHook((asking: boolean) => useWindowEvents(async () => {}, async () => {}, asking), { initialProps: false })
    expect(runtime.WindowShow).not.toHaveBeenCalled()
    rerender(true)
    expect(runtime.WindowUnminimise).toHaveBeenCalledOnce()
    expect(runtime.WindowShow).toHaveBeenCalledOnce()
  })
})
