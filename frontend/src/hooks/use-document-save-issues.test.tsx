// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, openDocument, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"
import { actionBlockedMessage } from "@/lib/guarded-save-message"

const { useWorkspace } = await import("@/hooks/use-workspace")

const first = { ...document, path: "/w/a/note.md", name: "note.md", version: "a1" }
const second = { ...document, path: "/w/b/note.md", name: "note.md", version: "b1" }
const clean = { ...document, path: "/w/clean.md", name: "clean.md", version: "c1" }

async function workspaceWithDocuments() {
  const snapshot = { ...workspace, tree: [first, second, clean].map((item) => ({
    name: item.name, path: item.path, relative: item.path.slice(3),
    isDir: false, label: 0, identity: `${item.path}-id`,
  })) }
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(snapshot))
  bindings.ReopenWorkspace.mockResolvedValue(snapshot)
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  act(() => {
    view.result.current.setDocuments([
      { ...first, readOnly: false, dirty: false },
      { ...second, readOnly: false, dirty: false },
      { ...clean, readOnly: false, dirty: false },
    ])
    view.result.current.updateDocument(first.path, "mine a")
    view.result.current.updateDocument(second.path, "mine b")
  })
  return view
}

describe("path-scoped document save issues", () => {
  beforeEach(resetBindings)

  it("preserves multiple issues and selects the active one with a relative label", async () => {
    const view = await workspaceWithDocuments()
    bindings.SaveDocument.mockImplementation(async (path: string) => {
      if (path === first.path) throw new Error('"note.md" changed on disk since it was opened')
      throw new Error('"note.md" is no longer on disk')
    })
    bindings.ReadDocument.mockResolvedValue({ ...first, content: "outside a", version: "a2" })

    await act(async () => { await view.result.current.saveDocuments([first.path, second.path]) })
    await waitFor(() => expect(view.result.current.saveIssues).toHaveLength(2))

    act(() => view.result.current.activateDocument(first.path))
    expect(view.result.current.saveIssue).toMatchObject({ path: first.path, kind: "conflict" })
    expect(view.result.current.saveIssueLabel).toBe("a/note.md")
    act(() => view.result.current.activateDocument(second.path))
    expect(view.result.current.saveIssue).toMatchObject({ path: second.path, kind: "missing" })
    expect(view.result.current.saveIssueLabel).toBe("b/note.md")
    act(() => view.result.current.activateDocument(clean.path))
    expect(view.result.current.saveIssue?.path).toBe(first.path)
    expect(view.result.current.saveIssueLabel).toBe("a/note.md")
  })

  it("uses the disk version only for the requested conflict path", async () => {
    const view = await workspaceWithDocuments()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    bindings.ReadDocument.mockImplementation(async (path: string) => ({
      ...(path === first.path ? first : second), path, content: `outside ${path}`, version: `${path}-v2`,
    }))
    await act(async () => { await view.result.current.saveDocuments([first.path, second.path]) })
    await waitFor(() => expect(view.result.current.saveIssues).toHaveLength(2))

    await act(async () => { await view.result.current.resolveConflict(second.path, "useDisk") })

    expect(view.result.current.documents.find((item) => item.path === second.path)).toMatchObject({
      content: `outside ${second.path}`, dirty: false,
    })
    expect(view.result.current.documents.find((item) => item.path === first.path)?.content).toBe("mine a")
    expect(view.result.current.saveIssues.map((issue) => issue.path)).toEqual([first.path])
  })

  it("keeps an ordinary deleted-file operation outside save topology", async () => {
    bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer in this workspace'))
    const view = renderHook(() => useWorkspace())

    await act(async () => { await view.result.current.openDocument(document.path) })

    expect(view.result.current.saveIssues).toEqual([])
    expect(view.result.current.saveIssue).toBeNull()
    // Reported on the operation strip rather than as an action error, because a
    // listing that has gone out of date is offered a fresh one - the point here
    // is that the reader is told and that it is not a save issue.
    expect(view.result.current.operationAlert).toMatch(/note\.md.*no longer/i)
    expect(view.result.current.operationAlertRetryable).toBe(true)
  })

  it("does not let an old Use Disk read overwrite a reopened session", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "outside", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.saveIssue?.kind).toBe("conflict"))

    const oldRead = deferred<typeof document>()
    bindings.ReadDocument.mockReset()
    bindings.ReadDocument
      .mockReturnValueOnce(oldRead.promise)
      .mockResolvedValueOnce({ ...document, content: "reopened", version: "v3" })
    let resolving!: Promise<void>
    act(() => { resolving = view.result.current.resolveConflict(document.path, "useDisk") })
    await waitFor(() => expect(bindings.ReadDocument).toHaveBeenCalledTimes(1))

    let closing!: Promise<void>
    act(() => { closing = view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => {
      await view.result.current.resolveUnsavedAction("discard")
      await closing
      await view.result.current.openDocument(document.path)
      view.result.current.updateDocument(document.path, "new session edit")
    })
    bindings.SaveDocument.mockReset()
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "new session edit", version: "v4" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(bindings.SaveDocument).toHaveBeenCalledWith(
      document.path, "new session edit", "v3", document.identity,
    )
    await act(async () => {
      oldRead.resolve({ ...document, content: "old outside", version: "v2" })
      await resolving
    })

    expect(view.result.current.documents[0]).toMatchObject({ content: "new session edit", dirty: false })
  })

  it("shows a duplicate refusal only beside its related document issue", async () => {
    const view = await workspaceWithDocuments()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { await view.result.current.saveDocuments([first.path, second.path]) })
    act(() => view.result.current.activateDocument(first.path))

    await act(async () => { await view.result.current.duplicateDocument(first.path) })

    expect(view.result.current.actionError).toContain(actionBlockedMessage("duplicate", []))
    act(() => view.result.current.activateDocument(second.path))
    expect(view.result.current.actionError).toBeNull()
  })

  it.each([
    ["rename", (view: Awaited<ReturnType<typeof workspaceWithDocuments>>) => view.result.current.renameEntry("/w/a", "renamed", "entry-id")],
    ["move", (view: Awaited<ReturnType<typeof workspaceWithDocuments>>) => view.result.current.moveEntry("/w/a", "/w/target", "entry-id", "target-id")],
  ] as const)("shows a %s refusal only beside issues inside its target", async (action, run) => {
    const view = await workspaceWithDocuments()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { await view.result.current.saveDocuments([first.path, second.path]) })
    act(() => view.result.current.activateDocument(first.path))

    await act(async () => { await run(view).catch(() => undefined) })

    expect(view.result.current.actionError).toContain(actionBlockedMessage(action, []))
    act(() => view.result.current.activateDocument(second.path))
    expect(view.result.current.actionError).toBeNull()
  })

  it("keeps an unrelated action failure visible and dismisses it independently", async () => {
    const view = await workspaceWithDocuments()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { await view.result.current.saveDocuments([first.path, second.path]) })
    await waitFor(() => expect(view.result.current.saveIssues).toHaveLength(2))
    bindings.SetFinderLabel.mockRejectedValue(new Error("the folder color could not be changed"))

    await act(async () => { await view.result.current.setFinderLabel("/w", 2, "entry-id") })

    expect(view.result.current.actionError).toBeNull()
    expect(view.result.current.operationAlert).toMatch(/color could not be changed/i)
    const firstIssuePath = view.result.current.saveIssue!.path
    act(() => view.result.current.dismissError(firstIssuePath))
    expect(view.result.current.saveIssues).toHaveLength(1)
    expect(view.result.current.operationAlert).toMatch(/color could not be changed/i)

    act(() => view.result.current.dismissOperationError())
    expect(view.result.current.operationAlert).toBeNull()
    expect(view.result.current.saveIssues).toHaveLength(1)
  })

  it("shows an applied folder-list warning independently from document issues", async () => {
    const view = await workspaceWithDocuments()
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    await act(async () => { await view.result.current.saveDocuments([first.path, second.path]) })
    bindings.CreateFolder.mockResolvedValue({
      workspace, path: "/w/new-folder", applied: true,
      warning: "The folder was created, but the folder list could not be refreshed.",
    })

    await act(async () => { await view.result.current.createFolder("/w", "new-folder") })

    expect(view.result.current.saveIssues).toHaveLength(2)
    expect(view.result.current.actionError).toBeNull()
    expect(view.result.current.operationAlert).toMatch(/folder list could not be refreshed/i)
    expect(view.result.current.operationAlertRetryable).toBe(true)
  })
})

describe("recovery topology transitions", () => {
  beforeEach(resetBindings)

  it.each([
    ['"sub" parent folder is missing from the workspace', "parent-missing"],
    ['workspace folder is unavailable: "w"', "workspace-unavailable"],
  ] as const)("replaces missing with %s instead of retrying a create", async (failure, kind) => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.saveIssue?.kind).toBe("missing"))
    bindings.ReadDocument.mockRejectedValue(new Error(failure))

    await act(async () => { await view.result.current.restoreDocument(document.path) })

    expect(view.result.current.saveIssue).toMatchObject({ path: document.path, kind })
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(1)
  })

  it("saves the held edit when its original workspace path returns", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('workspace folder is unavailable: "w"'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.saveIssue?.kind).toBe("workspace-unavailable"))
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v2" })

    await act(async () => { await view.result.current.retryDocument(document.path) })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      document.path, "edited in memory", "v1", document.identity,
    )
    expect(view.result.current.saveIssue).toBeNull()
    expect(view.result.current.documents[0]?.dirty).toBe(false)
  })

  it("turns retry into missing-file recovery when the original file is absent", async () => {
    bindings.SaveDocument
      .mockRejectedValueOnce(new Error('"sub" parent folder is missing from the workspace'))
      .mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.saveIssue?.kind).toBe("parent-missing"))

    await act(async () => { await view.result.current.retryDocument(document.path) })

    expect(view.result.current.saveIssue).toMatchObject({ path: document.path, kind: "missing" })
  })

  it("drops queued Retry after an earlier save clears the issue", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is open in another program'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(view.result.current.saveIssue?.kind).toBe("locked")
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReset()
    bindings.SaveDocument.mockReturnValueOnce(saving.promise)
    act(() => { void view.result.current.saveOnce(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())
    let retrying!: Promise<void>
    act(() => { retrying = view.result.current.retryDocument(document.path) })

    await act(async () => {
      saving.resolve({ ...document, content: "edited in memory", version: "v2" })
      await retrying
    })

    expect(bindings.SaveDocument).toHaveBeenCalledOnce()
    expect(view.result.current.saveIssue).toBeNull()
  })

  it("drops queued Restore after an earlier save clears missing", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(view.result.current.saveIssue?.kind).toBe("missing")
    const readsBefore = bindings.ReadDocument.mock.calls.length
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReset()
    bindings.SaveDocument.mockReturnValueOnce(saving.promise)
    act(() => { void view.result.current.saveOnce(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())
    let restoring!: Promise<void>
    act(() => { restoring = view.result.current.restoreDocument(document.path) })

    await act(async () => {
      saving.resolve({ ...document, content: "edited in memory", version: "v2" })
      await restoring
    })

    expect(bindings.ReadDocument).toHaveBeenCalledTimes(readsBefore)
    expect(view.result.current.saveIssue).toBeNull()
  })
})
