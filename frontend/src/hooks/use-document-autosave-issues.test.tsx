// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bindings, document, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

describe("autosave after a path-scoped issue", () => {
  beforeEach(() => {
    resetBindings()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it("waits for a new edit instead of retrying the same failure forever", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    act(() => view.result.current.updateDocument(document.path, "first edit"))

    await act(async () => { await vi.advanceTimersByTimeAsync(801) })
    expect(bindings.SaveDocument).toHaveBeenCalledOnce()
    expect(view.result.current.saveIssue?.kind).toBe("read-only")
    act(() => view.result.current.dismissError(document.path))
    expect(view.result.current.saveIssue).toBeNull()
    expect(view.result.current.hasSaveIssue(document.path)).toBe(true)
    expect(view.result.current.saveStateForPath(document.path)).toBe("Edited")
    await act(async () => { await vi.advanceTimersByTimeAsync(1_602) })
    expect(bindings.SaveDocument).toHaveBeenCalledOnce()

    act(() => view.result.current.updateDocument(document.path, "second edit"))
    expect(view.result.current.hasSaveIssue(document.path)).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(801) })
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(2)
  })

  it("lets the reader retry a read-only issue after restoring access", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is read-only'))
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    act(() => view.result.current.updateDocument(document.path, "held edit"))
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(view.result.current.saveIssue?.kind).toBe("read-only")
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "held edit", version: "v2" })

    await act(async () => { await view.result.current.retryDocument(document.path) })

    expect(view.result.current.saveIssue).toBeNull()
    expect(view.result.current.documents[0]).toMatchObject({ content: "held edit", dirty: false })
  })
})
