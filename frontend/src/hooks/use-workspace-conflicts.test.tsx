// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, openDocument, resetBindings } from "./use-workspace.test-support"
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("a document that changed on disk", () => {
  beforeEach(resetBindings)

  it("offers the version on disk instead of a bare failure", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed elsewhere", version: "v2" })

    await act(async () => { await view.result.current.saveDocument(document.path) })

    await waitFor(() => expect(view.result.current.conflict).toEqual({
      path: document.path,
      diskContent: "changed elsewhere",
      diskVersion: "v2",
      diskIdentity: document.identity,
    }))
  })

  it("fails closed with guidance when the disk file has no verifiable identity", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({
      ...document, content: "changed elsewhere", version: "v2", identity: "",
    })

    await act(async () => { await view.result.current.saveDocument(document.path) })

    expect(view.result.current.conflict).toBeNull()
    expect(view.result.current.saveIssue).toMatchObject({
      kind: "generic",
      message: expect.stringMatching(/could not be verified/i),
      detail: expect.stringMatching(/reopen.*check access/i),
    })
  })

  it("keeps my version by saving over the file when I choose to", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" changed on disk since it was opened'))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed elsewhere", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v3" })
    await act(async () => { await view.result.current.resolveConflict(document.path, "keepMine") })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      document.path, "edited in memory", "v2", document.identity,
    )
    expect(view.result.current.conflict).toBeNull()
    expect(view.result.current.documents[0]?.dirty).toBe(false)
  })

  it("takes the version on disk and drops my edit when I choose to", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed elsewhere", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    await act(async () => { await view.result.current.resolveConflict(document.path, "useDisk") })

    expect(view.result.current.documents[0]?.content).toBe("changed elsewhere")
    expect(view.result.current.documents[0]?.dirty).toBe(false)
    expect(view.result.current.conflict).toBeNull()
  })

  it("rejects a same-content replacement and uses its verified identity for Keep Mine", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(
      new Error('"note.md" changed on disk since it was opened'),
    )
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValue({
      ...document, content: "edited in memory", identity: "replacement-id",
    })

    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict?.diskIdentity).toBe("replacement-id"))
    bindings.SaveDocument.mockResolvedValue({
      ...document, content: "edited in memory", version: "v2", identity: "saved-id",
    })

    await act(async () => { await view.result.current.resolveConflict(document.path, "keepMine") })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      document.path, "edited in memory", document.version, "replacement-id",
    )
    expect(view.result.current.documents[0]?.identity).toBe("saved-id")
  })

  it("uses the identity returned by one save for the next save", async () => {
    const view = await openDocument(useWorkspace)
    bindings.SaveDocument.mockResolvedValueOnce({
      ...document, content: "edited in memory", version: "v2", identity: "saved-id",
    })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    act(() => view.result.current.updateDocument(document.path, "next edit"))
    bindings.SaveDocument.mockResolvedValueOnce({
      ...document, content: "next edit", version: "v3", identity: "next-id",
    })

    await act(async () => { await view.result.current.saveDocument(document.path) })

    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(
      1, document.path, "edited in memory", document.version, document.identity,
    )
    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(
      2, document.path, "next edit", "v2", "saved-id",
    )
    expect(view.result.current.documents[0]?.identity).toBe("next-id")
  })
})

describe("a document deleted while it was open", () => {
  beforeEach(resetBindings)

  it("offers to write the buffer back, because it is the only copy left", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    const view = await openDocument(useWorkspace)

    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.missingPath).toBe(document.path))

    bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer on disk'))
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v9" })
    await act(async () => { await view.result.current.restoreDocument(document.path) })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(document.path, "edited in memory", "", "")
    expect(view.result.current.missingPath).toBeNull()
    expect(view.result.current.documents[0]?.dirty).toBe(false)
  })

  it("does not overwrite a file recreated at the missing path", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.missingPath).toBe(document.path))

    bindings.ReadDocument.mockResolvedValue({ ...document, content: "new file", version: "new-v1" })
    await act(async () => { await view.result.current.restoreDocument(document.path) })

    expect(bindings.SaveDocument).toHaveBeenCalledTimes(1)
    expect(view.result.current.conflict).toEqual({
      path: document.path,
      diskContent: "new file",
      diskVersion: "new-v1",
      diskIdentity: document.identity,
    })
  })

  it("does not offer overwrite when a recreated file cannot be verified", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    const view = await openDocument(useWorkspace)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    bindings.ReadDocument.mockResolvedValue({
      ...document, content: "new file", version: "new-v1", identity: "",
    })

    await act(async () => { await view.result.current.restoreDocument(document.path) })

    expect(view.result.current.conflict).toBeNull()
    expect(view.result.current.saveIssue).toMatchObject({
      kind: "generic", message: expect.stringMatching(/could not be verified/i),
    })
    expect(bindings.SaveDocument).toHaveBeenCalledOnce()
  })
})

describe("closing a document while an edit is still settling", () => {
  beforeEach(resetBindings)

  it("closes it instead of doing nothing at all", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "landed late", version: "v2" })

    await act(async () => {
      const closing = view.result.current.closeDocument(document.path)
      view.result.current.updateDocument(document.path, "landed late")
      await closing
    })

    expect(view.result.current.documents).toHaveLength(0)
  })
})

describe("closing a document whose save fails", () => {
  beforeEach(resetBindings)

  it("keeps the document open so the edit is not discarded", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error("permission denied"))
    const view = await openDocument(useWorkspace)

    // Closing now asks rather than silently refusing, so the tab survives
    // until the reader answers.
    act(() => { void view.result.current.closeDocument(document.path) })

    await waitFor(() => expect(view.result.current.saveState).toBe("Save failed"))
    expect(view.result.current.documents.map((entry: { path: string }) => entry.path)).toContain(document.path)
    expect(view.result.current.documents[0]?.content).toBe("edited in memory")
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
  })
})

describe("the read-only flag on an open document", () => {
  beforeEach(resetBindings)

  it("clears once a save proves the file is writable", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: true })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    expect(view.result.current.documents[0]?.readOnly).toBe(true)

    // The reader unlocked the file in Finder, so the save goes through and the
    // standing note must stop claiming otherwise.
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "now writable", version: "v2" })
    await act(async () => { view.result.current.updateDocument(document.path, "now writable") })
    await act(async () => { await view.result.current.saveDocument(document.path) })

    expect(view.result.current.documents[0]?.readOnly).toBe(false)
  })

  it("sets itself when a save is refused as read-only", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))

    await act(async () => { view.result.current.updateDocument(document.path, "locked after opening") })
    await act(async () => { await view.result.current.saveDocument(document.path) })

    await waitFor(() => expect(view.result.current.documents[0]?.readOnly).toBe(true))
  })
})

describe("a restore refused because a file exists there again", () => {
  beforeEach(resetBindings)

  it("offers the same recovery as any other conflict", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => { view.result.current.updateDocument(document.path, "the buffer being restored") })
    // Exactly what Go sends for a compare-and-create refusal.
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened: a file exists there again'))
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "recreated by something else", version: "v9" })

    await act(async () => { await view.result.current.saveDocument(document.path) })

    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())
    expect(view.result.current.conflict?.diskContent).toBe("recreated by something else")
  })
})
