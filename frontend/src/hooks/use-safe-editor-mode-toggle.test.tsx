// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useSafeEditorModeToggle } from "@/hooks/use-safe-editor-mode-toggle"

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe("safe editor mode toggle", () => {
  it("settles a dirty source before entering formatted mode", async () => {
    const saving = deferred<boolean>()
    const saveDocument = vi.fn(() => saving.promise)
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true, saveDocument, toggle,
    }))

    let request!: Promise<void>
    act(() => { request = view.result.current() })
    expect(saveDocument).toHaveBeenCalledWith("/w/note.md")
    expect(toggle).not.toHaveBeenCalled()
    await act(async () => { saving.resolve(true); await request })
    expect(toggle).toHaveBeenCalledOnce()
  })

  it("stays in source mode when the edit cannot be saved", async () => {
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true,
      saveDocument: async () => false, toggle,
    }))
    await act(async () => { await view.result.current() })
    expect(toggle).not.toHaveBeenCalled()
  })

  it("does not switch a different document after a pending save", async () => {
    const saving = deferred<boolean>()
    const toggle = vi.fn()
    const view = renderHook(
      ({ path }) => useSafeEditorModeToggle({
        mode: "source", activePath: path, dirty: true,
        saveDocument: () => saving.promise, toggle,
      }),
      { initialProps: { path: "/w/one.md" } },
    )
    let request!: Promise<void>
    act(() => { request = view.result.current() })
    view.rerender({ path: "/w/two.md" })
    await act(async () => { saving.resolve(true); await request })
    expect(toggle).not.toHaveBeenCalled()
  })

  it("runs only one save while a toggle is pending", async () => {
    const saving = deferred<boolean>()
    const saveDocument = vi.fn(() => saving.promise)
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true, saveDocument, toggle,
    }))
    let first!: Promise<void>
    act(() => { first = view.result.current(); void view.result.current() })
    expect(saveDocument).toHaveBeenCalledOnce()
    await act(async () => { saving.resolve(true); await first })
    expect(toggle).toHaveBeenCalledOnce()
  })
})
