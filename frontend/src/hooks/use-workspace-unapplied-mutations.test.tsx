// @vitest-environment jsdom
import { act, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, document, resetBindings, trashIdentity } from "./use-workspace.test-support"
import { entryIdentity, root, rootEntry, rootIdentity, showDocument, showWorkspace } from "./use-workspace-mutation.test-support"
import type { WorkspaceSnapshot } from "@/types"

describe("unapplied mutation outcomes", () => {
  beforeEach(resetBindings)

  it("fails closed for a nil document result", async () => {
    const view = await showWorkspace()
    bindings.CreateDocument.mockResolvedValue(null)
    await expect(view.result.current.createDocument(root.path, "new.md")).rejects.toThrow(/not applied/i)
    expect(view.result.current.documents).toEqual([])
    expect(view.result.current.snapshot).toEqual(root)
  })

  it("fails closed when Duplicate has no captured identity", async () => {
    const unverified = {
      ...root, tree: [{ ...rootEntry, identity: undefined }],
    } as unknown as WorkspaceSnapshot
    const view = await showWorkspace(unverified)
    bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
    await act(async () => { await view.result.current.openDocument(document.path) })

    await act(async () => { await view.result.current.duplicateDocument(document.path) })

    expect(bindings.DuplicateDocument).not.toHaveBeenCalled()
    expect(view.result.current.documents).toHaveLength(1)
    expect(view.result.current.actionError).toMatch(/could not be verified/i)
  })

  /** The same moment the other operations answer: the backend says the entry is
      no longer in this workspace, so the listing the reader is looking at is
      older than the folder and a fresh one is what fixes their view. Here
      rather than beside its siblings because this file's fixtures are the ones
      that let DuplicateDocument be reached at all - elsewhere the snapshot has
      no tree, so duplicate refuses on the identity lookup first. */
  it("offers a fresh folder list when Duplicate finds the entry gone", async () => {
    const view = await showDocument()
    bindings.DuplicateDocument.mockRejectedValue(
      new Error('"note.md" is no longer in this workspace'),
    )

    await act(async () => { await view.result.current.duplicateDocument(document.path) })

    expect(view.result.current.operationAlertRetryable).toBe(true)
    expect(view.result.current.operationAlert).toMatch(/no longer in this workspace/)
  })

  it("keeps the original session when Duplicate detects a replacement", async () => {
    const view = await showDocument()
    bindings.DuplicateDocument.mockRejectedValue(
      new Error('"note.md" changed before it could be duplicated'),
    )

    await act(async () => { await view.result.current.duplicateDocument(document.path) })

    expect(bindings.DuplicateDocument).toHaveBeenCalledWith(document.path, entryIdentity)
    expect(view.result.current.documents).toHaveLength(1)
    expect(view.result.current.documents[0]?.path).toBe(document.path)
    expect(view.result.current.snapshot).toEqual(root)
    expect(view.result.current.actionError).toMatch(/changed before/i)
  })

  it("fails closed for unapplied rename and Finder results", async () => {
    const view = await showDocument()
    bindings.RenameEntry.mockResolvedValue({ applied: false, warning: "backend did not confirm rename" })
    await expect(view.result.current.renameEntry(document.path, "renamed.md", entryIdentity)).rejects.toThrow(/not applied/i)
    expect(view.result.current.documents[0]?.path).toBe(document.path)

    bindings.SetFinderLabel.mockResolvedValue({ applied: false, warning: "backend did not confirm label" })
    await act(async () => { await view.result.current.setFinderLabel(root.path, 2, rootIdentity) })
    expect(view.result.current.snapshot).toEqual(root)
    expect(view.result.current.actionError).toMatch(/not applied/i)
  })

  it("does not call entry mutation bindings without captured identities", async () => {
    const view = await showDocument()

    await expect(view.result.current.renameEntry(document.path, "renamed.md", "")).rejects.toThrow(/verified/i)
    await expect(view.result.current.moveEntry(document.path, root.path, entryIdentity, "")).rejects.toThrow(/verified/i)
    await act(async () => { await view.result.current.setFinderLabel(document.path, 2, "") })

    expect(bindings.RenameEntry).not.toHaveBeenCalled()
    expect(bindings.MoveEntry).not.toHaveBeenCalled()
    expect(bindings.SetFinderLabel).not.toHaveBeenCalled()
  })

  it("does not remove workspace state for an unapplied Trash result", async () => {
    const entry = { name: "note.md", path: document.path, relative: "note.md", isDir: false, label: 0 }
    const before = { ...root, tree: [entry] } as unknown as WorkspaceSnapshot
    const view = await showWorkspace(before)
    bindings.TrashEntry.mockResolvedValue({
      workspace: { ...root, tree: [] }, path: document.path,
      isDir: false, applied: false, warning: "backend did not confirm Trash",
    })

    await expect(view.result.current.trashEntry(document.path, trashIdentity)).rejects.toThrow(/not applied/i)

    expect(view.result.current.snapshot).toEqual(before)
    await waitFor(() => expect(view.result.current.actionError).toMatch(/not applied/i))
  })
})
