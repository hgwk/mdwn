// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, deferred, document, openDocument, openedWorkspace, resetBindings, trashIdentity, workspace } from "./use-workspace.test-support"
import { actionBusyMessage } from "@/lib/guarded-save-message"
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("workspace lifecycle races", () => {
  beforeEach(resetBindings)

  it("waits for an in-flight save before completing Discard", async () => {
    const saving = deferred<typeof document>()
    let diskContent = document.content
    bindings.SaveDocument.mockReturnValueOnce(saving.promise).mockImplementation(async (_path, content) => {
      diskContent = content
      return { ...document, content, version: "v3" }
    })
    bindings.QuitApplication.mockResolvedValue(undefined)
    const view = await openDocument(useWorkspace)

    act(() => { void view.result.current.saveOnce(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())
    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    let resolving!: Promise<void>
    act(() => { resolving = view.result.current.resolveUnsavedAction("discard") })
    expect(bindings.QuitApplication).not.toHaveBeenCalled()

    await act(async () => {
      diskContent = "edited in memory"
      saving.resolve({
        ...document, content: "edited in memory", version: "v2", identity: "autosave-id",
      })
      await resolving
    })
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(
      2, document.path, document.content, "v2", "autosave-id",
    )
    expect(diskContent).toBe(document.content)
  })

  it("drops queued keep-mine after an earlier save resolves the issue", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error("document changed on disk"))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "outside", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    const retry = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValueOnce(retry.promise).mockResolvedValueOnce({ ...document, version: "v4" })
    act(() => { void view.result.current.saveOnce(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(2))
    let resolving!: Promise<void>
    act(() => { resolving = view.result.current.resolveConflict(document.path, "keepMine") })
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(2)

    await act(async () => {
      retry.resolve({ ...document, content: "edited in memory", version: "v3" })
      await resolving
    })
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(2)
    expect(view.result.current.saveIssue).toBeNull()
  })

  it("ignores a document read that finishes after the workspace changes", async () => {
    const reading = deferred<typeof document>()
    bindings.ReadDocument.mockReturnValue(reading.promise)
    const view = renderHook(() => useWorkspace())
    let opening!: Promise<void>
    act(() => { opening = view.result.current.openDocument(document.path) })

    const other = { path: "/other", name: "other", entries: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockResolvedValue(other)
    await act(async () => { await view.result.current.openWorkspace() })
    await act(async () => {
      reading.resolve(document)
      await opening
    })

    expect(view.result.current.snapshot?.path).toBe("/other")
    expect(view.result.current.documents).toEqual([])
    expect(view.result.current.activePath).toBeNull()
  })

  /** The other branch of the same try. A read that succeeds late is dropped and
      the test above says so; a read that *fails* late reported into whichever
      workspace is open by then - so a folder the reader had left could put a
      strip above their editor naming a document that is not in this workspace
      at all, and these strips stay until they are dismissed. Removing that
      guard failed nothing, which is how it stayed unnoticed. */
  it("says nothing about a document read that fails after the workspace changes", async () => {
    const reading = deferred<typeof document>()
    bindings.ReadDocument.mockReturnValue(reading.promise)
    const view = renderHook(() => useWorkspace())
    let opening!: Promise<void>
    act(() => { opening = view.result.current.openDocument(document.path) })

    const other = { path: "/other", name: "other", entries: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockResolvedValue(other)
    await act(async () => { await view.result.current.openWorkspace() })
    await act(async () => {
      reading.reject(new Error('"one.md" could not be read'))
      await opening
    })

    expect(view.result.current.snapshot?.path).toBe("/other")
    expect(view.result.current.operationAlert).toBeNull()
    expect(view.result.current.actionError).toBeNull()
  })

  it("does not change a later tab selection when an earlier close finishes", async () => {
    const second = { ...document, path: "/w/two.md", name: "two.md" }
    bindings.ReadDocument.mockImplementation(async (path: string) => path === second.path ? second : document)
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openDocument(document.path)
      await view.result.current.openDocument(second.path)
      view.result.current.activateDocument(document.path)
      view.result.current.updateDocument(document.path, "edited")
    })
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValue(saving.promise)
    let closing!: Promise<void>
    act(() => { closing = view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())
    act(() => view.result.current.activateDocument(second.path))

    await act(async () => {
      saving.resolve({ ...document, content: "edited", version: "v2" })
      await closing
    })
    expect(view.result.current.activePath).toBe(second.path)
  })

  it("executes a guarded action only once when resolve is pressed twice", async () => {
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValue(saving.promise)
    bindings.TrashEntry.mockResolvedValue({ path: "/w", isDir: true, workspace, applied: true })
    const view = await openDocument(useWorkspace)
    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry("/w", trashIdentity) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    let first!: Promise<void>
    let second!: Promise<void>
    act(() => {
      first = view.result.current.resolveUnsavedAction("save")
      second = view.result.current.resolveUnsavedAction("save")
    })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())
    await act(async () => {
      saving.resolve({ ...document, content: "edited in memory", version: "v2" })
      await Promise.all([first, second, trashing])
    })
    expect(bindings.TrashEntry).toHaveBeenCalledOnce()
  })
})

describe("duplicating while an edit is still settling", () => {
  beforeEach(resetBindings)

  it("copies what the reader can see, not the stale file", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openWorkspace()
      await view.result.current.openDocument(document.path)
    })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "landed late", version: "v2" })
    const copy = { ...document, path: "/w/note copy.md", name: "note copy.md", version: "copy-v1" }
    bindings.DuplicateDocument.mockResolvedValue({ workspace, document: copy, applied: true })

    // The editor flushes its change into state in the same tick as the
    // shortcut, so the buffer looks clean when the duplicate starts.
    await act(async () => {
      const duplicating = view.result.current.duplicateDocument(document.path)
      view.result.current.updateDocument(document.path, "landed late")
      await duplicating
    })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(
      document.path, "landed late", "v1", document.identity,
    )
    const saveOrder = bindings.SaveDocument.mock.invocationCallOrder[0]
    const duplicateOrder = bindings.DuplicateDocument.mock.invocationCallOrder[0]
    expect(saveOrder).toBeLessThan(duplicateOrder)
  })
})

describe("acting on a document while an edit is still settling", () => {
  beforeEach(resetBindings)

  it("still asks before trashing an edit that was mid-flight", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false, applied: true })

    act(() => {
      void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined)
      view.result.current.updateDocument(document.path, "landed late")
    })

    // Without the barrier nothing looked dirty, the prompt was skipped and the
    // pre-edit file went to Trash.
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    expect(bindings.TrashEntry).not.toHaveBeenCalled()
  })

  it("renames only after the edit has reached the file", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "landed late", version: "v2" })
    bindings.RenameEntry.mockResolvedValue({
      workspace, oldPath: document.path, newPath: "/w/renamed.md", isDir: false, applied: true,
    })

    await act(async () => {
      const renaming = view.result.current.renameEntry(document.path, "renamed.md", "entry-id")
      view.result.current.updateDocument(document.path, "landed late")
      await renaming
    })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(
      document.path, "landed late", "v1", document.identity,
    )
    expect(bindings.SaveDocument.mock.invocationCallOrder[0]).toBeLessThan(bindings.RenameEntry.mock.invocationCallOrder[0])
  })
})

describe("a quit requested while another prompt is open", () => {
  beforeEach(resetBindings)

  it("says why it did not happen", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false, applied: true })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => { view.result.current.updateDocument(document.path, "dirty") })

    // A trash confirmation is waiting for an answer.
    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    // Clicking the window's close button lands here, and used to vanish.
    await act(async () => { await view.result.current.quitApplication() })

    await waitFor(() => expect(view.result.current.actionError).toBe(actionBusyMessage(true)))
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
  })

  it("stays quiet when the reader cancels the quit prompt itself", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => { view.result.current.updateDocument(document.path, "dirty") })

    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })

    expect(view.result.current.actionError).toBeNull()
  })
})

describe("choosing Save in a prompt for a document that cannot be saved", () => {
  beforeEach(resetBindings)

  /** The same for quitting, which is the one action that takes every unsaved
      edit with it. Choosing Save there when the save cannot succeed must not
      quit anyway: the trash equivalent below is tested and this was not.

      I tried to check this in the running app first and could not - emitting
      mdwn:before-close from the page delivers the event to the Go side as well,
      which closes the window, so the backend was gone before I pressed anything
      and it looked like the app had quit on me. */
  it("does not quit when the save it offered could not be done", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "work that cannot be written") })

    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("save") })

    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await waitFor(() => expect(view.result.current.actionError).toMatch(/note\.md/))
    // The work is still here to be rescued.
    expect(view.result.current.documents[0]?.content).toBe("work that cannot be written")
  })

  it("names the document that blocked the action", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false, applied: true })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "cannot be written") })

    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    await act(async () => { await view.result.current.resolveUnsavedAction("save") })

    // The reader already knows a save failed; what they need is which file
    // stopped the thing they asked for.
    await waitFor(() => expect(view.result.current.actionError).toMatch(/note\.md/))
    expect(bindings.TrashEntry).not.toHaveBeenCalled()
  })
})

describe("opening a file from another folder while a buffer cannot be saved", () => {
  beforeEach(resetBindings)

  it("keeps the workspace rather than switching away from work it cannot write", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.ReadDocument.mockResolvedValue({ ...document })
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "hours of work") })
    bindings.OpenFile.mockResolvedValue({
      workspace: { path: "/other", name: "other", entries: [] },
      document: { path: "/other/opened.md", name: "opened.md", content: "opened", version: "x1" },
      workspaceIdentity: "other-id", documentIdentity: "opened-id",
    })
    bindings.ReadExternalFile.mockRejectedValue(new Error('"opened.md" is outside the active workspace'))

    // Switching folders replaces every open document, so a save that cannot
    // land must stop it - otherwise the whole workspace of unsaved work goes.
    act(() => { void view.result.current.openFile("/other/opened.md").catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("save") })

    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.documents[0]).toMatchObject({ content: "hours of work", dirty: true })
    await waitFor(() => expect(view.result.current.actionError).toMatch(/note\.md/))
  })
})

describe("a tree that has gone out of date", () => {
  beforeEach(resetBindings)

  /** MDWN has no file watcher, so the tree is as old as the last time it was
      read. Measured in the running app: deleting a document outside and clicking
      its row refuses with "ghost.md" is no longer in this workspace and opens no
      tab, which is right - but the row stays, and the app has just learned that
      what it is drawing is out of date. It already has the recovery for that,
      RefreshWorkspace behind "Retry folder list", and offered it only after a
      warning. A reader whose tree is stale had nothing to press.

      The phrase is the backend's own contract term, pinned on the Go side for
      the save classifier that reads it too. */
  it("offers to refresh the folder list when a row's document has gone", async () => {
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockRejectedValue(new Error('"ghost.md" is no longer in this workspace'))

    await act(async () => { await view.result.current.openDocument("/w/ghost.md") })

    expect(view.result.current.operationAlert).toMatch(/no longer in this workspace/)
    expect(view.result.current.operationAlertRetryable).toBe(true)
  })

  /** A document that is still listed and still there, and simply could not be
      read - a permission, a device error - is not something a fresh folder list
      fixes, so it stays an error with nothing to press. */
  it("does not offer it for a failure the folder list cannot fix", async () => {
    const view = await openDocument(useWorkspace)
    // A path that is not already open, or openDocument returns without reading.
    bindings.ReadDocument.mockRejectedValue(new Error('"other.md" cannot be read'))

    await act(async () => { await view.result.current.openDocument("/w/other.md") })

    expect(view.result.current.operationAlertRetryable).toBe(false)
    expect(view.result.current.error).toMatch(/cannot be read/)
  })
})
