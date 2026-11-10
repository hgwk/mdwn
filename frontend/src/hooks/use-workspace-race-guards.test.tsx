// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, openedWorkspace, resetBindings, trashIdentity, workspace } from "./use-workspace.test-support"
import { actionBlockedMessage } from "@/lib/guarded-save-message"
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("reopening the remembered workspace", () => {
  beforeEach(resetBindings)

  it("keeps a folder that may be on an unavailable removable volume", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/Volumes/w")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "w"'))

    const view = renderHook(() => useWorkspace())
    await act(async () => { await Promise.resolve() })

    await waitFor(() => expect(bindings.ReopenWorkspace).toHaveBeenCalled())
    expect(localStorage.getItem("mdwn.recent-workspace")).toBe("/Volumes/w")
    expect(view.result.current.snapshot).toBeNull()
  })

  // Every refusal dialog in the app strips the JavaScript type name off the
  // front of a rejection before showing it. The banner did not, so a reader who
  // unplugged the drive their notes live on was told "Error: workspace folder is
  // unavailable" - the one surface that still leaked how the message travelled.
  it("shows the refusal as a sentence rather than a JavaScript rejection", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/Volumes/notes")
    bindings.ReopenWorkspace.mockRejectedValue(
      new Error('workspace folder is unavailable: "notes"'),
    )

    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(view.result.current.error).toMatch(/cannot be found/i))

    expect(view.result.current.error).toBe("\u201Cnotes\u201D, the folder open last time, cannot be found. It may be on a drive that is not connected.")
  })

  it("does not read non-folder wording out of an unavailable workspace name", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/Volumes/is not a folder")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "is not a folder"'))

    renderHook(() => useWorkspace())
    await waitFor(() => expect(bindings.ReopenWorkspace).toHaveBeenCalled())

    expect(localStorage.getItem("mdwn.recent-workspace")).toBe("/Volumes/is not a folder")
  })

  it("retries a retained workspace after its volume returns", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/Volumes/notes")
    bindings.ReopenWorkspace
      .mockRejectedValueOnce(new Error('workspace folder is unavailable: "notes"'))
      .mockResolvedValueOnce({ ...workspace, path: "/Volumes/notes", name: "notes" })
    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(view.result.current.error).toMatch(/cannot be found/i))
    expect(view.result.current.recentWorkspaceName).toBe("notes")

    await act(async () => { await view.result.current.retryRecentWorkspace() })

    expect(view.result.current.snapshot?.path).toBe("/Volumes/notes")
    expect(view.result.current.recentWorkspaceName).toBeNull()
    expect(localStorage.getItem("mdwn.recent-workspace")).toBe("/Volumes/notes")
  })

  it("forgets a remembered path that points at a file", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/w/note.md")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is missing: "note.md" is not a folder'))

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
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openWorkspace()
      await view.result.current.openDocument(document.path)
    })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { view.result.current.updateDocument(document.path, "cannot be written") })

    await act(async () => { await view.result.current.duplicateDocument(document.path) })

    expect(bindings.DuplicateDocument).not.toHaveBeenCalled()
    await waitFor(() => expect(view.result.current.actionError).toBe(actionBlockedMessage("duplicate", [])))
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

  it("does not read picker cancellation out of a quoted folder name", async () => {
    bindings.OpenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "selection cancelled"'))
    const view = renderHook(() => useWorkspace())

    await act(async () => { await view.result.current.openWorkspace() })

    expect(view.result.current.error).toMatch(/selection cancelled/)
  })
})

describe("discarding after autosave has already written", () => {
  beforeEach(resetBindings)

  it("puts the file back to what the reader had persisted", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false, applied: true })

    // Dirty, then ask to trash: the prompt opens and the baseline is captured.
    await act(async () => { view.result.current.updateDocument(document.path, "typed while deciding") })
    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    // Autosave lands while the prompt is still open, so the edit is on disk.
    bindings.SaveDocument.mockResolvedValue({
      ...document, content: "typed while deciding", version: "v2", identity: "autosave-id",
    })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(bindings.SaveDocument).toHaveBeenCalledWith(
      document.path, "typed while deciding", "v1", document.identity,
    )

    // Discard has to undo that write, or it was a lie.
    bindings.SaveDocument.mockResolvedValue({ ...document, content: document.content, version: "v3" })
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      document.path, document.content, "v2", "autosave-id",
    )
  })

  it("refuses to roll back over a change made outside MDWN", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false, applied: true })

    await act(async () => { view.result.current.updateDocument(document.path, "typed while deciding") })
    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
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
