// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { bindings, deferred, document, entryIdentity, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")
const { useRecoveryCopies } = await import("./use-recovery-copies")

const never = () => new Promise<never>(() => {})
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const { path } = document

beforeEach(() => {
  resetBindings()
  vi.useFakeTimers()
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.RefreshWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
  bindings.KeepRecoveryCopy.mockResolvedValue("copy-1")
  bindings.RemoveRecoveryCopy.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.useRealTimers() })

async function opened() {
  const { result } = renderHook(() => {
    const parts = useWorkspace()
    return { ...parts, copies: useRecoveryCopies(parts) }
  })
  await act(() => result.current.openWorkspace())
  await act(() => result.current.openDocument(path))
  return { now: () => result.current, type: (text: string) => act(async () => { result.current.updateDocument(path, text) }) }
}

it("keeps a copy of what is typed while a rename is waited for", async () => {
  const { now, type } = await opened()
  bindings.RenameEntry.mockImplementation(never)
  act(() => { void now().renameEntry(path, "other", entryIdentity).catch(() => {}) })
  await wait(100)
  await type("mine")
  await wait(5000)
  expect(bindings.KeepRecoveryCopy).not.toHaveBeenCalled()
  await wait(1500)
  expect(bindings.KeepRecoveryCopy).toHaveBeenCalledWith("", expect.objectContaining({ content: "mine" }))
  expect(now().copies.unsaved).toEqual([{ name: document.name, kept: true }])
})

it("keeps no copy for someone who types on without a pause", async () => {
  const { type } = await opened()
  bindings.SaveDocument.mockImplementation(async (_: string, content: string) => ({ ...document, content, version: `v:${content.length}` }))
  let text = ""
  for (let key = 0; key < 100; key += 1) { await type(text += "x"); await wait(300) }
  expect(bindings.SaveDocument.mock.calls.length).toBeGreaterThan(4)
  expect(bindings.KeepRecoveryCopy).not.toHaveBeenCalled()
})

it("lets the reader stop waiting to quit, and the system know at once", async () => {
  const { now, type } = await opened()
  const save = deferred<typeof document>()
  bindings.SaveDocument.mockReturnValue(save.promise)
  await type("mine")
  await wait(1000)
  act(() => { void now().quitApplication() })
  await wait(4000)
  expect(now().unsavedAction).toBeNull()
  await wait(1500)
  expect(now().unsavedAction?.waiting).toBe("can be called off")
  expect(bindings.QuitCancelled).toHaveBeenCalled()

  await act(() => now().resolveUnsavedAction("cancel"))
  expect([now().unsavedAction, now().resolvingUnsaved]).toEqual([null, false])
  // The answer comes after all: it is a save, and no longer a reason to quit.
  await act(async () => { save.resolve({ ...document, content: "mine", version: "v2" }) })
  await wait(1000)
  expect(bindings.QuitApplication).not.toHaveBeenCalled()
  expect(now().documents[0].dirty).toBe(false)
})

it("goes on to quit by itself when the drive answers", async () => {
  const { now, type } = await opened()
  const save = deferred<typeof document>()
  bindings.SaveDocument.mockReturnValue(save.promise)
  await type("mine")
  act(() => { void now().quitApplication() })
  await wait(8000)
  await act(async () => { save.resolve({ ...document, content: "mine", version: "v2" }) })
  await wait(0)
  expect(bindings.QuitApplication).toHaveBeenCalled()
  expect(now().unsavedAction).toBeNull()
})

it("moves nothing to the Trash once the wait for a folder listing was given up", async () => {
  const { now } = await opened()
  const listing = deferred<typeof workspace>()
  bindings.RefreshWorkspace.mockReturnValue(listing.promise)
  await act(async () => { window.dispatchEvent(new Event("focus")) })
  let outcome = "waiting"
  act(() => { void now().trashEntry(path, entryIdentity).then(() => { outcome = "moved" }, () => { outcome = "not moved" }) })
  await wait(6000)
  expect(now().unsavedAction?.waiting).toBe("can be called off")
  await act(() => now().resolveUnsavedAction("cancel"))
  await wait(0)
  expect([outcome, now().resolvingUnsaved, now().error]).toEqual(["not moved", false, null])
  await act(async () => { listing.resolve(workspace) })
  await wait(100)
  expect(bindings.TrashEntry).not.toHaveBeenCalled()
  expect(now().documents).toHaveLength(1)
})

it("says that what has begun cannot be stopped", async () => {
  const { now } = await opened()
  bindings.TrashEntry.mockImplementation(never)
  act(() => { void now().trashEntry(path, entryIdentity).catch(() => {}) })
  await wait(6000)
  expect(now().unsavedAction?.waiting).toBe("under way")
  await act(() => now().resolveUnsavedAction("cancel"))
  expect(now().unsavedAction?.waiting).toBe("under way")
})

it("keeps an edit whose discarding was waited for and given up", async () => {
  const { now, type } = await opened()
  bindings.SaveDocument.mockRejectedValue(new Error("no space left on device"))
  await type("mine")
  await wait(1000)
  act(() => { void now().closeDocument(path) })
  await wait(100)
  expect(now().unsavedAction?.waiting).toBeUndefined()
  const save = deferred<typeof document>()
  bindings.SaveDocument.mockReturnValue(save.promise)
  act(() => { void now().saveDocument(path) })
  act(() => { void now().resolveUnsavedAction("discard") })
  await wait(6000)
  expect(now().unsavedAction?.waiting).toBe("can be called off")
  await act(() => now().resolveUnsavedAction("cancel"))
  await act(async () => { save.reject(new Error("no space left on device")) })
  await wait(1000)
  expect(now().documents[0]).toMatchObject({ content: "mine", dirty: true })
  expect(now().resolvingUnsaved).toBe(false)
})
