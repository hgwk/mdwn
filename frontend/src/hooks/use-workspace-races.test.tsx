// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, deferred, document, openDocument, resetBindings, workspace } from "./use-workspace.test-support"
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
      saving.resolve({ ...document, content: "edited in memory", version: "v2" })
      await resolving
    })
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(2, document.path, document.content, "v2")
    expect(diskContent).toBe(document.content)
  })

  it("serializes keep-mine behind an in-flight save for the same path", async () => {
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
    act(() => { resolving = view.result.current.resolveConflict("keepMine") })
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(2)

    await act(async () => {
      retry.resolve({ ...document, content: "edited in memory", version: "v3" })
      await resolving
    })
    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(3, document.path, "edited in memory", "v2")
  })

  it("ignores a document read that finishes after the workspace changes", async () => {
    const reading = deferred<typeof document>()
    bindings.ReadDocument.mockReturnValue(reading.promise)
    const view = renderHook(() => useWorkspace())
    let opening!: Promise<void>
    act(() => { opening = view.result.current.openDocument(document.path) })

    const other = { path: "/other", name: "other", entries: [] }
    bindings.OpenWorkspace.mockResolvedValue(other)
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
    bindings.TrashEntry.mockResolvedValue({ path: "/w", workspace })
    const view = await openDocument(useWorkspace)
    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry("/w") })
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
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "landed late", version: "v2" })
    bindings.DuplicateDocument.mockResolvedValue({ ...document, path: "/w/note copy.md", name: "note copy.md", version: "copy-v1" })

    // The editor flushes its change into state in the same tick as the
    // shortcut, so the buffer looks clean when the duplicate starts.
    await act(async () => {
      const duplicating = view.result.current.duplicateDocument(document.path)
      view.result.current.updateDocument(document.path, "landed late")
      await duplicating
    })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(document.path, "landed late", "v1")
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
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false })

    act(() => {
      void view.result.current.trashEntry(document.path).catch(() => undefined)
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
    bindings.RenameEntry.mockResolvedValue({ workspace, oldPath: document.path, newPath: "/w/renamed.md", isDir: false })

    await act(async () => {
      const renaming = view.result.current.renameEntry(document.path, "renamed.md")
      view.result.current.updateDocument(document.path, "landed late")
      await renaming
    })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(document.path, "landed late", "v1")
    expect(bindings.SaveDocument.mock.invocationCallOrder[0]).toBeLessThan(bindings.RenameEntry.mock.invocationCallOrder[0])
  })
})

describe("reopening the remembered workspace", () => {
  beforeEach(resetBindings)

  it("forgets a folder that is gone", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/w")
    bindings.ReopenWorkspace.mockRejectedValue(new Error("workspace folder is missing: w"))

    const view = renderHook(() => useWorkspace())
    await act(async () => { await Promise.resolve() })

    await waitFor(() => expect(localStorage.getItem("mdwn.recent-workspace")).toBeNull())
    expect(view.result.current.snapshot).toBeNull()
  })

  it("forgets a remembered path that points at a file", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/w/note.md")
    bindings.ReopenWorkspace.mockRejectedValue(new Error("workspace folder is missing: note.md is not a folder"))

    renderHook(() => useWorkspace())
    await act(async () => { await Promise.resolve() })

    await waitFor(() => expect(localStorage.getItem("mdwn.recent-workspace")).toBeNull())
  })

  it("keeps a folder that is only unreachable right now", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/Volumes/backup/notes")
    bindings.ReopenWorkspace.mockRejectedValue(new Error("permission denied"))

    renderHook(() => useWorkspace())
    await act(async () => { await Promise.resolve() })

    // An unmounted drive must not cost the reader their remembered folder.
    await waitFor(() => expect(bindings.ReopenWorkspace).toHaveBeenCalled())
    expect(localStorage.getItem("mdwn.recent-workspace")).toBe("/Volumes/backup/notes")
  })
})

describe("an action refused because the document cannot be saved", () => {
  beforeEach(resetBindings)

  it("says the duplicate did not happen instead of doing nothing", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "cannot be written") })

    await act(async () => { await view.result.current.duplicateDocument(document.path) })

    expect(bindings.DuplicateDocument).not.toHaveBeenCalled()
    await waitFor(() => expect(view.result.current.actionError).toMatch(/not duplicated/i))
  })
})

describe("a picker the reader dismissed", () => {
  beforeEach(resetBindings)

  it("stays quiet, because nothing went wrong", async () => {
    bindings.OpenWorkspace.mockRejectedValue(new Error("folder selection cancelled"))
    const view = renderHook(() => useWorkspace())

    await act(async () => { await view.result.current.openWorkspace() })

    expect(view.result.current.error).toBeNull()
  })

  it("does not swallow a real failure that mentions cancelling", async () => {
    // Matching any message containing "cancel" hid genuine errors. Only the
    // phrase MDWN itself produces for a dismissed picker may be suppressed.
    bindings.OpenWorkspace.mockRejectedValue(new Error("the copy was cancelled by the filesystem"))
    const view = renderHook(() => useWorkspace())

    await act(async () => { await view.result.current.openWorkspace() })

    await waitFor(() => expect(view.result.current.error).toMatch(/cancelled by the filesystem/))
  })
})

describe("discarding after autosave has already written", () => {
  beforeEach(resetBindings)

  it("puts the file back to what the reader had persisted", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false })

    // Dirty, then ask to trash: the prompt opens and the baseline is captured.
    await act(async () => { view.result.current.updateDocument(document.path, "typed while deciding") })
    act(() => { void view.result.current.trashEntry(document.path).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    // Autosave lands while the prompt is still open, so the edit is on disk.
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "typed while deciding", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(bindings.SaveDocument).toHaveBeenCalledWith(document.path, "typed while deciding", "v1")

    // Discard has to undo that write, or it was a lie.
    bindings.SaveDocument.mockResolvedValue({ ...document, content: document.content, version: "v3" })
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(document.path, document.content, "v2")
  })

  it("refuses to roll back over a change made outside MDWN", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false })

    await act(async () => { view.result.current.updateDocument(document.path, "typed while deciding") })
    act(() => { void view.result.current.trashEntry(document.path).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    bindings.SaveDocument.mockResolvedValue({ ...document, content: "typed while deciding", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })

    // Somebody edited the file in another editor after MDWN's autosave, so the
    // rollback would destroy their work. It has to refuse and say so.
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })

    await waitFor(() => expect(view.result.current.error).toMatch(/changed on disk/))
    expect(bindings.TrashEntry).not.toHaveBeenCalled()
  })
})

describe("a quit requested while another prompt is open", () => {
  beforeEach(resetBindings)

  it("says why it did not happen", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => { view.result.current.updateDocument(document.path, "dirty") })

    // A trash confirmation is waiting for an answer.
    act(() => { void view.result.current.trashEntry(document.path).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    // Clicking the window's close button lands here, and used to vanish.
    await act(async () => { await view.result.current.quitApplication() })

    await waitFor(() => expect(view.result.current.actionError).toMatch(/open prompt/i))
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

  it("names the document that blocked the action", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "cannot be written") })

    act(() => { void view.result.current.trashEntry(document.path).catch(() => undefined) })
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
    bindings.OpenWorkspace.mockResolvedValue(workspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.ReadDocument.mockResolvedValue({ ...document })
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "hours of work") })
    bindings.OpenFile.mockResolvedValue({
      workspace: { path: "/other", name: "other", entries: [] },
      document: { path: "/other/opened.md", name: "opened.md", content: "opened", version: "x1" },
    })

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
