// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, openedWorkspace, resetBindings, trashIdentity, workspace } from "./use-workspace.test-support"
import { actionBusyMessage } from "@/lib/guarded-save-message"
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("a quit requested while another prompt is open", () => {
  beforeEach(resetBindings)

  it("says why it did not happen", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    bindings.TrashEntry.mockResolvedValue({ workspace, path: document.path, isDir: false, applied: true })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => { view.result.current.updateDocument(document.path, "dirty") })

    bindings.SaveDocument.mockRejectedValueOnce(new Error("offline"))

    // A trash confirmation is waiting for an answer.
    act(() => { void view.result.current.trashEntry(document.path, trashIdentity).catch(() => undefined) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())

    // Clicking the window's close button lands here, and used to vanish.
    await act(async () => { await view.result.current.quitApplication() })

    await waitFor(() => expect(view.result.current.operationAlert).toBe(actionBusyMessage(true)))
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
