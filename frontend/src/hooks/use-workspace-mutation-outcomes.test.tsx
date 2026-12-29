// @vitest-environment jsdom
import { act, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, resetBindings, trashIdentity } from "./use-workspace.test-support"
import { entryIdentity, root, rootEntry, rootIdentity, showDocument, showWorkspace, warning } from "./use-workspace-mutation.test-support"
import type { RenameResult, WorkspaceSnapshot } from "@/types"

describe("applied mutation outcomes", () => {
  beforeEach(resetBindings)

  it("applies CreateDocument and DuplicateDocument snapshots before showing warnings", async () => {
    const view = await showDocument()
    const created = { ...document, path: "/w/new.md", name: "new.md", content: "", version: "new-v1" }
    const copy = { ...document, path: "/w/note copy.md", name: "note copy.md", version: "copy-v1" }
    const afterCreate = { ...root, tree: [
      rootEntry,
      { name: created.name, path: created.path, relative: "new.md", isDir: false, label: 0, identity: "created-id" },
    ] }
    bindings.CreateDocument.mockResolvedValue({
      workspace: afterCreate, document: created, applied: true, warning,
    })

    await act(async () => { await view.result.current.createDocument(root.path, created.name) })
    expect(view.result.current.snapshot).toEqual(afterCreate)
    expect(view.result.current.documents.some((item) => item.path === created.path)).toBe(true)
    expect(view.result.current.operationAlert).toBe(warning)

    const afterDuplicate = { ...root, tree: [] }
    bindings.DuplicateDocument.mockResolvedValue({
      workspace: afterDuplicate, document: copy, applied: true, warning,
    })
    await act(async () => { await view.result.current.duplicateDocument(document.path) })
    expect(view.result.current.snapshot).toEqual(afterDuplicate)
    expect(view.result.current.documents.some((item) => item.path === copy.path)).toBe(true)
    expect(view.result.current.operationAlert).toBe(warning)
    expect(bindings.RefreshWorkspace).not.toHaveBeenCalled()
  })

  it("applies CreateFolder before showing its warning", async () => {
    const view = await showWorkspace()
    const after = { ...root, tree: [] }
    bindings.CreateFolder.mockResolvedValue({
      workspace: after, path: "/w/new-folder", applied: true, warning,
    })

    await act(async () => { await view.result.current.createFolder(root.path, "new-folder") })

    expect(view.result.current.snapshot).toEqual(after)
    expect(view.result.current.operationAlert).toBe(warning)
  })

  it.each([
    ["rename", "/w/folder/note.md", "/w/renamed/note.md"],
    ["move", "/w/folder/note.md", "/w/target/folder/note.md"],
  ] as const)("combines %s refresh and post-save warnings", async (kind, oldDocument, newDocument) => {
    const view = await showDocument(oldDocument)
    const mutation = deferred<RenameResult>()
    if (kind === "rename") bindings.RenameEntry.mockReturnValue(mutation.promise)
    else bindings.MoveEntry.mockReturnValue(mutation.promise)
    bindings.SaveDocument.mockRejectedValue(new Error("the remapped document is locked"))
    let action!: Promise<RenameResult>
    act(() => {
      action = kind === "rename"
        ? view.result.current.renameEntry("/w/folder", "renamed", entryIdentity)
        : view.result.current.moveEntry("/w/folder", "/w/target", entryIdentity, "target-id")
    })
    await waitFor(() => expect(kind === "rename" ? bindings.RenameEntry : bindings.MoveEntry).toHaveBeenCalled())
    act(() => view.result.current.updateDocument(oldDocument, "late edit"))
    const result = {
      workspace: root, oldPath: "/w/folder", newPath: newDocument.slice(0, -"/note.md".length),
      isDir: true, applied: true, warning,
    } as unknown as RenameResult

    await act(async () => {
      mutation.resolve(result)
      await action
    })

    expect(view.result.current.documents[0]?.path).toBe(newDocument)
    expect(view.result.current.operationAlert).toContain(warning)
    expect(view.result.current.operationAlert).toMatch(/could not be saved/i)
  })

  it.each([
    ["label", (view: Awaited<ReturnType<typeof showWorkspace>>) => view.result.current.setFinderLabel("/w", 2, rootIdentity), "SetFinderLabel"],
    ["reset icon", (view: Awaited<ReturnType<typeof showWorkspace>>) => view.result.current.resetFinderIcon("/w", rootIdentity), "ResetFinderIcon"],
  ] as const)("applies the Finder %s outcome and warning", async (_label, run, bindingName) => {
    const view = await showWorkspace()
    const result = { workspace: root, path: "/w", applied: true, warning }
    bindings[bindingName].mockResolvedValue(result)

    await act(async () => { await run(view) })

    expect(view.result.current.snapshot).toEqual(root)
    expect(view.result.current.operationAlert).toBe(warning)
  })

  it("keeps an applied Trash result while showing its warning", async () => {
    const entry = { name: "note.md", path: document.path, relative: "note.md", isDir: false, label: 0 }
    const before = { ...root, tree: [entry] } as unknown as WorkspaceSnapshot
    const after = { ...root, tree: [] } as unknown as WorkspaceSnapshot
    const view = await showWorkspace(before)
    bindings.TrashEntry.mockResolvedValue({
      workspace: after, path: document.path, isDir: false, applied: true, warning,
    })

    await act(async () => { await view.result.current.trashEntry(document.path, trashIdentity) })

    expect(view.result.current.snapshot).toEqual(after)
    expect(view.result.current.operationAlert).toBe(warning)
  })

  it("refreshes the folder list without blessing an unverified open session", async () => {
    const view = await showWorkspace()
    const created = {
      ...document, path: "/w/new.md", name: "new.md", content: "", version: "new-v1", identity: "",
    }
    const patched = { ...root, tree: [
      ...root.tree,
      { name: created.name, path: created.path, relative: created.name, isDir: false, label: 0, identity: "" },
    ] }
    bindings.CreateDocument.mockResolvedValue({
      workspace: patched, document: created, identity: "", applied: true, warning,
    })
    await act(async () => { await view.result.current.createDocument(root.path, created.name) })
    expect(view.result.current.operationAlertRetryable).toBe(true)
    const refreshed = { ...patched, tree: patched.tree.map((entry) => (
      entry.path === created.path ? { ...entry, identity: "verified-id" } : entry
    )) }
    bindings.RefreshWorkspace.mockResolvedValue(refreshed)

    await act(async () => { await view.result.current.retryOperationWorkspace() })

    expect(view.result.current.operationAlert).toBeNull()
    expect(view.result.current.snapshot).toEqual(refreshed)
    expect(view.result.current.documents.find((item) => item.path === created.path)?.identity).toBe("")
    act(() => view.result.current.updateDocument(created.path, "new text"))
    bindings.SaveDocument.mockRejectedValue(new Error('"new.md" changed on disk since it was opened'))
    bindings.ReadDocument.mockResolvedValue({
      ...created, content: "", version: "verified-v1", identity: "verified-id",
    })
    await act(async () => { await view.result.current.saveDocument(created.path) })
    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      created.path, "new text", created.version, "",
    )
    expect(view.result.current.conflict?.diskIdentity).toBe("verified-id")
  })

  it("keeps folder-list retry available when refresh still fails", async () => {
    const view = await showWorkspace()
    bindings.CreateFolder.mockResolvedValue({
      workspace: root, path: "/w/new-folder", applied: true, warning,
    })
    await act(async () => { await view.result.current.createFolder(root.path, "new-folder") })
    bindings.RefreshWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "w"'))

    await act(async () => { await view.result.current.retryOperationWorkspace() })

    expect(view.result.current.snapshot).toEqual(root)
    expect(view.result.current.operationAlert).toContain(warning)
    expect(view.result.current.operationAlert).toMatch(/"w" cannot be found/)
    expect(view.result.current.operationAlertRetryable).toBe(true)
  })

  it("keeps the tree stable on normal save while carrying its lineage token", async () => {
    const view = await showDocument()
    act(() => view.result.current.updateDocument(document.path, "saved text"))
    bindings.SaveDocument.mockResolvedValue({
      ...document, content: "saved text", version: "v2", identity: "saved-id",
    })

    await act(async () => { await view.result.current.saveDocument(document.path) })

    expect(view.result.current.snapshot).toBe(root)
    expect(view.result.current.documents[0]?.identity).toBe("saved-id")
    const copy = { ...document, path: "/w/note copy.md", name: "note copy.md", identity: "copy-id" }
    bindings.DuplicateDocument.mockResolvedValue({
      workspace: root, document: copy, identity: copy.identity, applied: true,
    })
    await act(async () => { await view.result.current.duplicateDocument(document.path) })
    expect(bindings.DuplicateDocument).toHaveBeenCalledWith(document.path, entryIdentity)
  })
})
