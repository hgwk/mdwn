// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, openedWorkspace, resetBindings, trashIdentity } from "./use-workspace.test-support"
import { actionBusyMessage } from "@/lib/guarded-save-message"

const { useWorkspace } = await import("@/hooks/use-workspace")

const kept = { ...document, path: "/w/kept.md", name: "kept.md" }
const removedEntry = { name: "remove.md", path: "/w/remove.md", relative: "remove.md", isDir: false, label: 0 }
const sourceEntry = { name: document.name, path: document.path, relative: document.name, isDir: false, label: 0, identity: "entry-id" }
const workspace = { path: "/w", name: "w", identity: "root-id", tree: [removedEntry, sourceEntry] }

async function showWorkspace() {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  return view
}

describe("workspace lifecycle serialization", () => {
  beforeEach(resetBindings)

  it("keeps an unrelated in-flight save current when another entry is trashed", async () => {
    const view = await showWorkspace()
    bindings.ReadDocument.mockResolvedValue(kept)
    await act(async () => { await view.result.current.openDocument(kept.path) })
    act(() => view.result.current.updateDocument(kept.path, "saved while trashing"))
    const saving = deferred<typeof kept>()
    bindings.SaveDocument.mockReturnValue(saving.promise)
    let save!: Promise<boolean>
    act(() => { save = view.result.current.saveDocument(kept.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())

    bindings.TrashEntry.mockResolvedValue({
      path: removedEntry.path, isDir: false, workspace: { ...workspace, tree: [] }, applied: true,
    })
    await act(async () => { await view.result.current.trashEntry(removedEntry.path, trashIdentity) })
    await act(async () => {
      saving.resolve({ ...kept, content: "saved while trashing", version: "v2" })
      await save
    })

    expect(view.result.current.documents[0]).toMatchObject({ path: kept.path, version: "v2", dirty: false })
    expect(view.result.current.saveFailures[kept.path]).toBeUndefined()
  })

  it("serializes another snapshot mutation behind the Trash backend call", async () => {
    const view = await showWorkspace()
    const trash = deferred<{ path: string; isDir: boolean; workspace: typeof workspace; applied: boolean }>()
    bindings.TrashEntry.mockReturnValue(trash.promise)
    let moving!: Promise<unknown>
    act(() => { moving = view.result.current.trashEntry(removedEntry.path, trashIdentity) })
    void moving.catch(() => undefined)
    await waitFor(() => expect(bindings.TrashEntry).toHaveBeenCalledOnce())

    const refreshed = { ...workspace, tree: [] }
    bindings.CreateFolder.mockResolvedValue({
      workspace: refreshed, path: "/w/later", applied: true,
    })
    let creating!: Promise<void>
    act(() => { creating = view.result.current.createFolder(workspace.path, "later") })
    expect(bindings.CreateFolder).not.toHaveBeenCalled()
    await act(async () => {
      trash.resolve({ path: removedEntry.path, isDir: false, workspace: refreshed, applied: true })
      await moving
      await creating
    })

    expect(bindings.CreateFolder).toHaveBeenCalledOnce()
    expect(view.result.current.snapshot).toEqual(refreshed)
  })

  it("finishes Trash before a later folder activation and leaves the later folder active", async () => {
    const view = await showWorkspace()
    const trash = deferred<{ path: string; isDir: boolean; workspace: typeof workspace; applied: boolean }>()
    bindings.TrashEntry.mockReturnValue(trash.promise)
    let moving!: Promise<unknown>
    act(() => { moving = view.result.current.trashEntry(removedEntry.path, trashIdentity) })
    await waitFor(() => expect(bindings.TrashEntry).toHaveBeenCalledOnce())

    const other = { path: "/other", name: "other", identity: "other-id", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockResolvedValue(other)
    let opening!: Promise<void>
    act(() => { opening = view.result.current.openWorkspace() })
    expect(bindings.OpenWorkspace).toHaveBeenCalledTimes(1)

    await act(async () => {
      trash.resolve({
        path: removedEntry.path, isDir: false, workspace: { ...workspace, tree: [] }, applied: true,
      })
      await moving
      await opening
    })
    expect(view.result.current.snapshot?.path).toBe(other.path)
  })

  it("keeps a document read when only the same workspace tree refreshes", async () => {
    const view = await showWorkspace()
    const reading = deferred<typeof document>()
    bindings.ReadDocument.mockReturnValue(reading.promise)
    let opening!: Promise<void>
    act(() => { opening = view.result.current.openDocument(document.path) })

    bindings.SetFinderLabel.mockResolvedValue({
      workspace: { ...workspace, tree: [{ ...removedEntry, label: 3 }] },
      path: removedEntry.path,
      applied: true,
    })
    await act(async () => { await view.result.current.setFinderLabel(removedEntry.path, 3, "entry-id") })
    await act(async () => {
      reading.resolve(document)
      await opening
    })

    expect(view.result.current.documents).toContainEqual({ ...document, dirty: false })
    expect(view.result.current.activePath).toBe(document.path)
  })

  it("runs concurrent folder selections in invocation order", async () => {
    const firstChoice = deferred<{ workspace: typeof workspace; workspaceIdentity: string }>()
    const second = { path: "/second", name: "second", tree: [] }
    bindings.OpenWorkspace
      .mockReturnValueOnce(firstChoice.promise)
      .mockResolvedValueOnce(openedWorkspace(second))
    bindings.ReopenWorkspace.mockImplementation(async (path: string) => path === workspace.path ? workspace : second)
    const view = renderHook(() => useWorkspace())
    let first!: Promise<void>
    let later!: Promise<void>
    act(() => {
      first = view.result.current.openWorkspace()
      later = view.result.current.openWorkspace()
    })
    await waitFor(() => expect(bindings.OpenWorkspace).toHaveBeenCalledOnce())

    await act(async () => {
      firstChoice.resolve(openedWorkspace(workspace))
      await first
      await later
    })
    expect(bindings.OpenWorkspace).toHaveBeenCalledTimes(2)
    expect(view.result.current.snapshot?.path).toBe(second.path)
    expect(view.result.current.busy).toBe(false)
  })

  it("does not let a late duplicate result overwrite a later folder switch", async () => {
    const view = await showWorkspace()
    bindings.ReadDocument.mockResolvedValue(document)
    await act(async () => { await view.result.current.openDocument(document.path) })
    const duplicate = deferred<{
      workspace: typeof workspace; document: typeof document; applied: boolean
    }>()
    bindings.DuplicateDocument.mockReturnValue(duplicate.promise)
    let copying!: Promise<void>
    act(() => { copying = view.result.current.duplicateDocument(document.path) })
    await waitFor(() => expect(bindings.DuplicateDocument).toHaveBeenCalledOnce())

    const other = { path: "/other", name: "other", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockImplementation(async (path: string) => path === workspace.path ? workspace : other)
    let switching!: Promise<void>
    act(() => { switching = view.result.current.openWorkspace() })
    expect(bindings.OpenWorkspace).toHaveBeenCalledTimes(1)
    await act(async () => {
      duplicate.resolve({
        workspace,
        document: { ...document, path: "/w/note copy.md", name: "note copy.md" },
        applied: true,
      })
      await copying
      await switching
    })

    expect(view.result.current.snapshot?.path).toBe(other.path)
    expect(view.result.current.documents).toEqual([])
  })

  it("orders remembered-folder activation before a later manual selection", async () => {
    const remembered = { path: "/remembered", name: "remembered", tree: [] }
    const other = { path: "/other", name: "other", tree: [] }
    const restoring = deferred<typeof remembered>()
    localStorage.setItem("mdwn.recent-workspace", remembered.path)
    bindings.ReopenWorkspace.mockReturnValueOnce(restoring.promise).mockResolvedValueOnce(other)
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(bindings.ReopenWorkspace).toHaveBeenCalledOnce())

    let opening!: Promise<void>
    act(() => { opening = view.result.current.openWorkspace() })
    expect(bindings.OpenWorkspace).not.toHaveBeenCalled()
    await act(async () => { restoring.resolve(remembered) })
    await waitFor(() => expect(bindings.OpenWorkspace).toHaveBeenCalledOnce())
    await act(async () => { await opening })

    expect(view.result.current.snapshot?.path).toBe(other.path)
  })

  it("orders an OS file-open before a later manual folder selection", async () => {
    const fileWorkspace = { path: "/file", name: "file", tree: [] }
    const other = { path: "/other", name: "other", tree: [] }
    const inspecting = deferred<{
      workspace: typeof fileWorkspace; document: typeof document
      workspaceIdentity: string; documentIdentity: string
    }>()
    bindings.OpenFile.mockReturnValue(inspecting.promise)
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockResolvedValue(other)
    bindings.ActivateOpenedFile.mockResolvedValue({
      workspace: fileWorkspace, document: { ...document, path: "/file/note.md" },
      workspaceIdentity: "file-id", documentIdentity: "note-id",
    })
    const view = renderHook(() => useWorkspace())
    let fileOpen!: Promise<unknown>
    let folderOpen!: Promise<void>
    act(() => {
      fileOpen = view.result.current.openFile("/file/note.md")
      folderOpen = view.result.current.openWorkspace()
    })
    await waitFor(() => expect(bindings.OpenFile).toHaveBeenCalledOnce())
    expect(bindings.OpenWorkspace).not.toHaveBeenCalled()

    await act(async () => { inspecting.resolve({
      workspace: fileWorkspace, document: { ...document, path: "/file/note.md" },
      workspaceIdentity: "file-id", documentIdentity: "note-id",
    }) })
    await waitFor(() => expect(bindings.OpenWorkspace).toHaveBeenCalledOnce())
    await act(async () => { await Promise.all([fileOpen, folderOpen]) })
    // What whoever asked from outside the window is told.
    expect(await fileOpen).toEqual({ path: "/file/note.md" })
    expect(view.result.current.snapshot?.path).toBe(other.path)
    expect(view.result.current.documents).toEqual([])
  })
})

describe("guard completion", () => {
  beforeEach(resetBindings)

  it("saves every affected document that becomes dirty before the action runs", async () => {
    const second = { ...document, path: "/w/two.md", name: "two.md", content: "two" }
    bindings.ReadDocument.mockImplementation(async (path: string) => path === second.path ? second : document)
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openDocument(document.path)
      await view.result.current.openDocument(second.path)
      view.result.current.updateDocument(document.path, "one changed")
    })
    const firstSave = deferred<typeof document>()
    const secondSave = deferred<typeof second>()
    bindings.SaveDocument.mockReturnValueOnce(firstSave.promise).mockReturnValueOnce(secondSave.promise)
    bindings.QuitApplication.mockResolvedValue(undefined)
    let quitting!: Promise<unknown>
    act(() => { quitting = view.result.current.quitApplication() })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())
    act(() => view.result.current.updateDocument(second.path, "two changed"))

    await act(async () => { firstSave.resolve({ ...document, content: "one changed", version: "v2" }) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(2))
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await act(async () => {
      secondSave.resolve({ ...second, content: "two changed", version: "v2" })
      await quitting
    })
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
  })

  it("blocks another guarded action until the confirmed action finishes", async () => {
    const view = await showWorkspace()
    bindings.ReadDocument.mockResolvedValue(document)
    await act(async () => { await view.result.current.openDocument(document.path) })
    act(() => view.result.current.updateDocument(document.path, "changed"))
    bindings.SaveDocument.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ...document, content: "changed", version: "v2" })
    const reopening = deferred<typeof workspace>()
    const other = { path: "/other", name: "other", identity: "other-id", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockClear()
    bindings.ReopenWorkspace.mockReturnValue(reopening.promise)
    let switching!: Promise<void>
    act(() => { switching = view.result.current.openWorkspace() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    act(() => { void view.result.current.resolveUnsavedAction("save") })
    await waitFor(() => expect(bindings.ReopenWorkspace).toHaveBeenCalled())

    await act(async () => { await view.result.current.quitApplication() })
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    // A log out may be waiting on it.
    expect(bindings.QuitCancelled).toHaveBeenCalledOnce()
    expect(view.result.current.actionError).toBe(actionBusyMessage(true))
    await act(async () => {
      reopening.resolve(other)
      await switching
    })
  })
})
