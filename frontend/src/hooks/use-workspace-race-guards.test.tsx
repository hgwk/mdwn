// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, resetBindings, trashIdentity, workspace } from "./use-workspace.test-support"
const { useWorkspace } = await import("@/hooks/use-workspace")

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
    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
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
