// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { bindings, document, resetBindings, trashIdentity } from "./use-workspace.test-support"
const { useWorkspace } = await import("@/hooks/use-workspace")

const entry = { name: "note.md", path: document.path, relative: "note.md", isDir: false, label: 0 }
const workspace = { path: "/w", name: "w", tree: [entry] }

async function openWorkspace() {
  bindings.OpenWorkspace.mockResolvedValue(workspace)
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
    bindings.OpenWorkspace.mockResolvedValue(other)
    bindings.ReopenWorkspace.mockResolvedValue(other)
    await act(async () => { await view.result.current.openWorkspace() })

    frame(0)
    await expect(trashing).rejects.toThrow(/item changed/i)
    expect(bindings.TrashEntry).not.toHaveBeenCalled()
    await waitFor(() => expect(view.result.current.actionError).toMatch(/item changed/i))
  })

  it("refuses Trash when a refreshed tree replaces the captured target", async () => {
    let frame!: FrameRequestCallback
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frame = callback; return 1 })
    const view = await openWorkspace()
    const trashing = view.result.current.trashEntry(document.path, trashIdentity)
    bindings.SetFinderLabel.mockResolvedValue({ ...workspace, tree: [{ ...entry, label: 2 }] })
    await act(async () => { await view.result.current.setFinderLabel(document.path, 2) })

    frame(0)
    await expect(trashing).rejects.toThrow(/item changed/i)
    expect(bindings.TrashEntry).not.toHaveBeenCalled()
  })
})

describe("a second guarded action", () => {
  beforeEach(resetBindings)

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
    bindings.OpenWorkspace.mockResolvedValue(other)
    await act(async () => { await view.result.current.openWorkspace() })

    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.actionError).toMatch(/open prompt/i)
    expect(bindings.ReopenWorkspace).toHaveBeenCalledTimes(1)
  })
})
