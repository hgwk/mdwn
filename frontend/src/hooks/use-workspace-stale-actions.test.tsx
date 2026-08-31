// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { bindings, document, openedWorkspace, resetBindings, trashIdentity } from "./use-workspace.test-support"
import { actionBusyMessage } from "@/lib/guarded-save-message"
const { useWorkspace } = await import("@/hooks/use-workspace")

const entry = { name: "note.md", path: document.path, relative: "note.md", isDir: false, label: 0 }
const workspace = { path: "/w", name: "w", tree: [entry] }

async function openWorkspace() {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  return view
}

describe("stale destructive actions", () => {
  beforeEach(resetBindings)
  afterEach(() => vi.restoreAllMocks())

  it("refuses Trash when the workspace changes during the editor flush delay", async () => {
    let frame!: FrameRequestCallback
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frame = callback; return 1 })
    const view = await openWorkspace()
    const trashing = view.result.current.trashEntry(document.path, trashIdentity)
    const other = { path: "/other", name: "other", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockResolvedValue(other)
    await act(async () => { await view.result.current.openWorkspace() })

    frame(0)
    await expect(trashing).rejects.toThrow(/workspace changed/i)
    expect(bindings.TrashEntry).not.toHaveBeenCalled()
    await waitFor(() => expect(view.result.current.actionError).toMatch(/workspace changed/i))
  })

  it("allows a same-workspace identity refresh and leaves target verification to Trash", async () => {
    let frame!: FrameRequestCallback
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frame = callback; return 1 })
    const view = await openWorkspace()
    const trashing = view.result.current.trashEntry(document.path, trashIdentity)
    bindings.SetFinderLabel.mockResolvedValue({
      workspace: { ...workspace, tree: [{ ...entry, label: 2 }] },
      path: document.path,
      applied: true,
    })
    bindings.TrashEntry.mockResolvedValue({
      workspace: { ...workspace, tree: [] }, path: document.path, isDir: false, applied: true,
    })
    await act(async () => { await view.result.current.setFinderLabel(document.path, 2, "entry-id") })

    frame(0)
    await expect(trashing).resolves.toMatchObject({ path: document.path, applied: true })
    expect(bindings.TrashEntry).toHaveBeenCalledWith(document.path, trashIdentity)
  })

  it("finishes Trash after saving an edit with a new file identity", async () => {
    const view = await openWorkspace()
    bindings.ReadDocument.mockResolvedValue(document)
    await act(async () => { await view.result.current.openDocument(document.path) })
    act(() => view.result.current.updateDocument(document.path, "edited before Trash"))
    bindings.TrashEntry.mockResolvedValue({
      workspace: { ...workspace, tree: [] }, path: document.path, isDir: false, applied: true,
    })
    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry(document.path, document.identity) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    bindings.SaveDocument.mockResolvedValue({
      ...document, content: "edited before Trash", version: "v2", identity: "saved-id",
    })

    await act(async () => { await view.result.current.resolveUnsavedAction("save"); await trashing })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(
      document.path, "edited before Trash", document.version, document.identity,
    )
    expect(bindings.TrashEntry).toHaveBeenCalledWith(document.path, document.identity)
    expect(view.result.current.documents).toEqual([])
  })
})

describe("a second guarded action", () => {
  beforeEach(resetBindings)

  // Compared against the function rather than a phrase: these four assertions
  // froze the old wording in four places, so rewording the refusal broke them
  // all while the behaviour they check - that it says a prompt was in the way
  // and not a running action - was unchanged.
  it("reports the open prompt even after autosave makes its document clean", async () => {
    const view = await openWorkspace()
    bindings.ReadDocument.mockResolvedValue(document)
    await act(async () => { await view.result.current.openDocument(document.path) })
    act(() => view.result.current.updateDocument(document.path, "edited"))
    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    const other = { path: "/other", name: "other", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    await act(async () => { await view.result.current.openWorkspace() })

    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.actionError).toBe(actionBusyMessage(true))
    expect(bindings.ReopenWorkspace).toHaveBeenCalledTimes(1)
  })
})
