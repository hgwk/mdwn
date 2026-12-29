// @vitest-environment jsdom
import { StrictMode } from "react"
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bindings, deferred, document, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")
const { useRecoveryCopies } = await import("./use-recovery-copies")

const readOnly = new Error('"note.md" is read-only')
const other = { ...document, path: "/w/sub/note.md", content: "other", identity: "other-id" }

async function start() {
  const view = renderHook(() => {
    const open = useWorkspace()
    return { ...open, recovery: useRecoveryCopies(open) }
  }, { wrapper: StrictMode })
  await act(async () => { await view.result.current.openRecentFolder("/w") })
  await act(async () => { await view.result.current.openDocument(document.path) })
  return view
}
type View = Awaited<ReturnType<typeof start>>
const type = (view: View, content: string, path = document.path) =>
  act(async () => { view.result.current.updateDocument(path, content) })
/** Lets time pass, then lets what the last render put off for no time run too. */
const pass = async (ms: number) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  await act(async () => { await vi.advanceTimersByTimeAsync(0) })
}
const lastKept = () => bindings.KeepRecoveryCopy.mock.calls.at(-1)

beforeEach(() => {
  vi.useFakeTimers()
  resetBindings()
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace({ ...workspace, path: "/other" }))
  bindings.ReadDocument.mockImplementation(async (path: string) => path === other.path ? other : { ...document })
  bindings.KeepRecoveryCopy.mockReset().mockImplementation(async (id: string) => id || "copy-1")
  bindings.RemoveRecoveryCopy.mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

describe("copies of edits that cannot be saved", () => {
  it("makes none for a document that saves", async () => {
    bindings.SaveDocument.mockImplementation(async (path: string, content: string) => ({ ...document, path, content, version: "v2" }))
    const view = await start()
    await type(view, "one")
    await pass(5000)
    await type(view, "two")
    await pass(5000)
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(2)
    expect(bindings.KeepRecoveryCopy).not.toHaveBeenCalled()
  })

  it("keeps the edit as soon as its save is stopped, with the version it began from", async () => {
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    expect(bindings.KeepRecoveryCopy.mock.calls).toEqual([["", {
      path: document.path, workspace: "/w", content: "held", version: "v1", identity: document.identity, base: document.content,
    }]])
  })

  it("sends the text the edit began from once, not with every write", async () => {
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    await type(view, "held, and more")
    await pass(2000)
    expect(bindings.KeepRecoveryCopy.mock.calls.map(([, edit]) => edit.base)).toEqual([document.content, undefined])
  })

  it("follows further typing into the same copy, without a write for every key", async () => {
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    for (const text of ["held 1", "held 12", "held 123"]) { await type(view, text); await pass(100) }
    expect(bindings.KeepRecoveryCopy).toHaveBeenCalledTimes(1)
    await pass(1000)
    expect(bindings.KeepRecoveryCopy).toHaveBeenCalledTimes(2)
    expect(lastKept()).toEqual(["copy-1", expect.objectContaining({ content: "held 123" })])
  })

  it("does not wait for ever on someone who keeps typing", async () => {
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    for (let count = 0; count < 14; count += 1) { await type(view, `held ${count}`); await pass(500) }
    expect(bindings.KeepRecoveryCopy.mock.calls.length).toBeGreaterThan(1)
  })

  it("removes the copy once the edit is saved", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "held", version: "v2" })
    await act(async () => { await view.result.current.retryDocument(document.path) })
    await pass(0)
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it.each(["keepMine", "useDisk"] as const)("removes the copy once a conflict is settled: %s", async (choice) => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" changed on disk since it was opened'))
    const view = await start()
    await type(view, "held")
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "elsewhere", version: "v2" })
    await pass(810)
    expect(bindings.KeepRecoveryCopy).toHaveBeenCalledTimes(1)
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "held", version: "v3" })
    await act(async () => { await view.result.current.resolveConflict(document.path, choice) })
    await pass(0)
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it("removes the copy when the reader discards the edit by closing the tab", async () => {
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    await act(async () => { void view.result.current.closeDocument(document.path); await vi.advanceTimersByTimeAsync(0) })
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })
    await pass(0)
    expect(view.result.current.documents).toEqual([])
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it("removes a copy whose first write was still running when the edit was saved", async () => {
    const write = deferred<string>()
    bindings.KeepRecoveryCopy.mockReturnValue(write.promise)
    bindings.SaveDocument.mockRejectedValueOnce(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "held", version: "v2" })
    await act(async () => { await view.result.current.retryDocument(document.path) })
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
    await act(async () => { write.resolve("late"); await vi.advanceTimersByTimeAsync(0) })
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["late"]])
  })

  it("gives documents of one name their own copies", async () => {
    let made = 0
    bindings.KeepRecoveryCopy.mockImplementation(async (id: string) => id || `copy-${made += 1}`)
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await act(async () => { await view.result.current.openDocument(other.path) })
    await type(view, "held")
    await type(view, "held too", other.path)
    await pass(810)
    expect(bindings.KeepRecoveryCopy.mock.calls.map(([id, edit]) => [id, edit.path, edit.content]))
      .toEqual([["", document.path, "held"], ["", other.path, "held too"]])
  })

  it("moves the copy with a document that is renamed", async () => {
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    await act(async () => { view.result.current.remapSessionPaths(document.path, "/w/new.md", false) })
    await pass(5000)
    expect(lastKept()).toEqual(["copy-1", expect.objectContaining({ path: "/w/new.md", content: "held" })])
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("says once that a copy could not be kept, and leaves editing and saving alone", async () => {
    bindings.KeepRecoveryCopy.mockRejectedValue(new Error("no space left on device"))
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    expect(view.result.current.recovery.failure).toContain("no space left on device")
    act(() => view.result.current.recovery.dismissFailure())
    await type(view, "held on")
    await pass(5000)
    expect(bindings.KeepRecoveryCopy.mock.calls.length).toBeGreaterThan(1)
    expect(view.result.current.recovery.failure).toBeNull()
    expect(view.result.current.documents[0]).toMatchObject({ content: "held on", dirty: true })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "held on", version: "v2" })
    await act(async () => { await view.result.current.retryDocument(document.path) })
    expect(view.result.current.documents[0]?.dirty).toBe(false)
  })

  it("takes the failure back once a copy is kept", async () => {
    bindings.KeepRecoveryCopy.mockRejectedValueOnce(new Error("no space left on device"))
    bindings.SaveDocument.mockRejectedValue(readOnly)
    const view = await start()
    await type(view, "held")
    await pass(810)
    expect(view.result.current.recovery.failure).not.toBeNull()
    await type(view, "held on")
    await pass(5000)
    expect(view.result.current.recovery.failure).toBeNull()
  })
})
