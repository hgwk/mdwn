// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { bindings, document, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")
const { useRecoveryCopies } = await import("./use-recovery-copies")

beforeEach(() => {
  vi.useFakeTimers()
  resetBindings()
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockResolvedValue({ ...document })
  bindings.KeepRecoveryCopy.mockReset().mockResolvedValue("copy-1")
  bindings.RemoveRecoveryCopy.mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

/** A share that has stopped answering: the save neither lands nor fails, so
    nothing says it was stopped, and ending MDWN by force took the edit. */
it("keeps an edit whose save does not come back, until it does", async () => {
  let land = (_: unknown) => {}
  bindings.SaveDocument.mockReturnValue(new Promise((resolve) => { land = resolve }))
  const { result } = renderHook(() => {
    const open = useWorkspace()
    useRecoveryCopies(open)
    return open
  })
  await act(async () => { await result.current.openRecentFolder("/w") })
  await act(async () => { await result.current.openDocument(document.path) })
  await act(async () => { result.current.updateDocument(document.path, "typed") })
  await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
  expect(bindings.KeepRecoveryCopy).not.toHaveBeenCalled()
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(bindings.KeepRecoveryCopy.mock.calls).toEqual([["", expect.objectContaining({ content: "typed", base: document.content })]])
  await act(async () => { land({ ...document, content: "typed", version: "v2" }); await vi.advanceTimersByTimeAsync(0) })
  expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
})
