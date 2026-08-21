// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import {
  bindings, document, entryIdentity, openedWorkspace, resetBindings, workspace,
} from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

async function dirtyWorkspace() {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockResolvedValue(document)
  const view = renderHook(() => useWorkspace())
  await act(async () => {
    await view.result.current.openWorkspace()
    await view.result.current.openDocument(document.path)
    view.result.current.updateDocument(document.path, "mine")
  })
  return view
}

function renamedResult(identity: string) {
  return {
    workspace: {
      ...workspace,
      tree: [{ ...workspace.tree[0], path: "/w/renamed.md", name: "renamed.md", identity }],
    },
    oldPath: document.path, newPath: "/w/renamed.md", isDir: false, applied: true,
  }
}

describe("explicit document identity recovery", () => {
  beforeEach(resetBindings)

  it("patches the tree after Keep Mine so Rename carries the saved identity", async () => {
    const view = await dirtyWorkspace()
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" changed on disk since it was opened'))
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "theirs", version: "v2", identity: "disk-id" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "mine", version: "v3", identity: "kept-id" })
    await act(async () => { await view.result.current.resolveConflict(document.path, "keepMine") })
    bindings.RenameEntry.mockResolvedValue(renamedResult("kept-id"))

    await act(async () => { await view.result.current.renameEntry(document.path, "renamed.md", view.result.current.snapshot!.tree[0].identity!) })

    expect(bindings.RenameEntry).toHaveBeenCalledWith(document.path, "renamed.md", "kept-id")
  })

  it("patches the tree after restoring a missing document", async () => {
    const view = await dirtyWorkspace()
    bindings.SaveDocument
      .mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
      .mockResolvedValueOnce({ ...document, content: "mine", version: "v2", identity: "restored-id" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer on disk'))
    await act(async () => { await view.result.current.restoreDocument(document.path) })
    bindings.RenameEntry.mockResolvedValue(renamedResult("restored-id"))

    await act(async () => { await view.result.current.renameEntry(document.path, "renamed.md", view.result.current.snapshot!.tree[0].identity!) })

    expect(bindings.RenameEntry).toHaveBeenCalledWith(document.path, "renamed.md", "restored-id")
  })

  it("uses the disk identity for Trash after Use Disk", async () => {
    const view = await dirtyWorkspace()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "theirs", version: "v2", identity: "disk-id" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await act(async () => { await view.result.current.resolveConflict(document.path, "useDisk") })
    const currentEntry = view.result.current.snapshot!.tree[0]
    bindings.InspectEntry.mockResolvedValue("disk-id")
    let target: Awaited<ReturnType<typeof view.result.current.inspectTrashTarget>> = null
    await act(async () => { target = await view.result.current.inspectTrashTarget(currentEntry) })
    bindings.TrashEntry.mockResolvedValue({
      workspace: { ...workspace, tree: [] }, path: document.path, isDir: false, applied: true,
    })

    await act(async () => { await view.result.current.trashEntry(document.path, target!.identity) })

    expect(bindings.InspectEntry).toHaveBeenCalledWith(document.path, "disk-id")
    expect(bindings.TrashEntry).toHaveBeenCalledWith(document.path, "disk-id")
    await waitFor(() => expect(view.result.current.documents).toEqual([]))
  })

  it("does not patch the tree during a conflict probe", async () => {
    const view = await dirtyWorkspace()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "theirs", version: "v2", identity: "disk-id" })

    await act(async () => { await view.result.current.saveDocument(document.path) })

    expect(view.result.current.snapshot?.tree[0].identity).toBe(entryIdentity)
  })
})
