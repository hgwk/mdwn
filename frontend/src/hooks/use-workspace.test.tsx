// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, deferred, document, openDocument, openedWorkspace, resetBindings, trashIdentity, workspace } from "./use-workspace.test-support"
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("dirty document lifecycle", () => {
  beforeEach(() => {
    resetBindings()
  })

  it("saves an edit made while close is waiting before removing the tab", async () => {
    const first = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ ...document, content: "latest", version: "v3" })
    const view = await openDocument(useWorkspace)
    let closing!: Promise<void>
    act(() => { closing = view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(1))

    act(() => view.result.current.updateDocument(document.path, "latest"))
    await act(async () => {
      first.resolve({ ...document, content: "edited in memory", version: "v2" })
      await closing
    })

    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(
      2, document.path, "latest", "v2", document.identity,
    )
    expect(view.result.current.documents).toEqual([])
  })

  it("keeps a newer edit dirty when keep-mine finishes", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error("document changed on disk"))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "outside", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    const keeping = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValueOnce(keeping.promise)
    let resolving!: Promise<void>
    act(() => { resolving = view.result.current.resolveConflict(document.path, "keepMine") })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(2))
    act(() => view.result.current.updateDocument(document.path, "newer edit"))
    await act(async () => {
      keeping.resolve({ ...document, content: "edited in memory", version: "v3" })
      await resolving
    })

    expect(view.result.current.documents[0]).toMatchObject({ content: "newer edit", version: "v3", dirty: true })
    expect(view.result.current.saveState).toBe("Edited")
  })

  it("does not let one successful concurrent save hide another failure", async () => {
    const second = { path: "/w/two.md", name: "two.md", content: "two", version: "v1" }
    bindings.ReadDocument.mockImplementation(async (path: string) => path === second.path ? second : document)
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openDocument(document.path)
      await view.result.current.openDocument(second.path)
    })
    act(() => {
      view.result.current.updateDocument(document.path, "one edited")
      view.result.current.updateDocument(second.path, "two edited")
    })
    bindings.SaveDocument.mockImplementation(async (path: string) => {
      if (path === document.path) throw new Error("first failed")
      return { ...second, content: "two edited", version: "v2" }
    })

    await act(async () => {
      expect(await view.result.current.saveDocuments([document.path, second.path])).toBe(false)
    })

    expect(view.result.current.saveState).toBe("Save failed")
    expect(view.result.current.error).toContain("first failed")
    expect(view.result.current.documents.find((item) => item.path === second.path)?.dirty).toBe(false)
  })

  it("saves the latest buffer before duplicating the file", async () => {
    const first = deferred<typeof document>()
    const copy = { ...document, path: "/w/note copy.md", name: "note copy.md", version: "copy-v1" }
    bindings.SaveDocument.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ ...document, content: "latest", version: "v3" })
    bindings.DuplicateDocument.mockResolvedValue({ workspace, document: copy, applied: true })
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openWorkspace()
      await view.result.current.openDocument(document.path)
      view.result.current.updateDocument(document.path, "edited in memory")
    })
    let duplicating!: Promise<void>
    act(() => { duplicating = view.result.current.duplicateDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(1))
    expect(bindings.DuplicateDocument).not.toHaveBeenCalled()

    act(() => view.result.current.updateDocument(document.path, "latest"))
    await act(async () => {
      first.resolve({ ...document, content: "edited in memory", version: "v2" })
      await duplicating
    })

    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(
      2, document.path, "latest", "v2", document.identity,
    )
    expect(bindings.DuplicateDocument).toHaveBeenCalledWith(document.path, "entry-id")
  })

  it("does not replace dirty buffers when an OS-opened file is cancelled", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.ReadDocument.mockResolvedValue(document)
    await act(async () => {
      await view.result.current.openDocument(document.path)
      view.result.current.updateDocument(document.path, "keep this")
    })
    bindings.OpenFile.mockResolvedValue({
      workspace: { path: "/other", name: "other", entries: [] },
      document: { path: "/other/opened.md", name: "opened.md", content: "opened", version: "x1" },
      workspaceIdentity: "other-id", documentIdentity: "opened-id",
    })
    bindings.ReadExternalFile.mockRejectedValue(new Error('"opened.md" is outside the active workspace'))
    act(() => { void view.result.current.openFile("/other/opened.md") })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })

    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.documents[0]).toMatchObject({ content: "keep this", dirty: true })
  })

  it("saves an affected buffer before moving its folder to Trash", async () => {
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v2" })
    bindings.TrashEntry.mockResolvedValue({
      path: "/w", isDir: true, workspace: { ...workspace, entries: [] }, applied: true,
    })
    const view = await openDocument(useWorkspace)
    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry("/w", trashIdentity) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => {
      await view.result.current.resolveUnsavedAction("save")
      await trashing
    })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(
      document.path, "edited in memory", "v1", document.identity,
    )
    expect(bindings.TrashEntry).toHaveBeenCalledWith("/w", trashIdentity)
    expect(view.result.current.documents).toEqual([])
  })

  it("does not quit until dirty buffers are explicitly handled", async () => {
    bindings.QuitApplication.mockResolvedValue(undefined)
    const view = await openDocument(useWorkspace)
    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })
    expect(bindings.QuitApplication).not.toHaveBeenCalled()

    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
  })
})

describe("closing a document that cannot be saved", () => {
  beforeEach(() => {
    resetBindings()
  })

  it("asks instead of ignoring the request", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    const view = await openDocument(useWorkspace)

    act(() => { void view.result.current.closeDocument(document.path) })

    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    expect(view.result.current.unsavedAction?.documentNames).toContain(document.name)
  })

  it("lets the reader discard the edit and close", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    const view = await openDocument(useWorkspace)
    act(() => { void view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    await act(async () => {
      await view.result.current.resolveUnsavedAction("discard")
    })

    await waitFor(() => expect(view.result.current.documents).toEqual([]))
  })
})
