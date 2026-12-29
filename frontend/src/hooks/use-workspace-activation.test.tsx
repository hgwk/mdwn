// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, document, openedWorkspace, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

const picked = { path: "/picked", name: "picked", tree: [] }
const active = { ...picked, tree: [{ name: "latest.md", path: "/picked/latest.md", isDir: false, label: 0 }] }

describe("workspace activation snapshots", () => {
  beforeEach(resetBindings)

  it("uses the snapshot returned by backend activation, not the earlier picker scan", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(picked))
    bindings.ReopenWorkspace.mockResolvedValue(active)
    const view = renderHook(() => useWorkspace())

    await act(async () => { await view.result.current.openWorkspace() })

    expect(view.result.current.snapshot).toEqual(active)
  })

  it("refreshes a same-workspace OS file open from the active backend", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    const refreshed = { ...initial, tree: [{ name: "note.md", path: document.path, isDir: false, label: 2 }] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    bindings.RefreshWorkspace.mockResolvedValue(refreshed)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({
      workspace: initial, document: { ...document, readOnly: false },
      workspaceIdentity: "w-id", documentIdentity: "note-id",
    })
    bindings.ReadExternalFile.mockResolvedValue({ ...document, readOnly: false })

    await act(async () => { await view.result.current.openFile(document.path) })

    expect(view.result.current.snapshot).toEqual(refreshed)
    expect(view.result.current.documents[0]?.path).toBe(document.path)
    expect(bindings.RefreshWorkspace).toHaveBeenCalledOnce()
    expect(bindings.ReopenWorkspace).toHaveBeenCalledOnce()
  })

  it("reloads an existing clean session from a verified same-workspace OS open", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    bindings.RefreshWorkspace.mockResolvedValue(initial)
    bindings.ReadDocument.mockResolvedValue({
      ...document, content: "old\nend\n", version: "old-v1", identity: "old-id", readOnly: false,
    })
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openWorkspace()
      await view.result.current.openDocument(document.path)
    })
    const latest = {
      ...document, content: "latest\nend\n", version: "latest-v2", identity: "latest-id", readOnly: true,
    }
    bindings.OpenFile.mockResolvedValue({
      workspace: initial, document: latest,
      workspaceIdentity: "w-id", documentIdentity: "latest-id",
    })
    bindings.ReadExternalFile.mockResolvedValue(latest)

    await act(async () => { await view.result.current.openFile(document.path) })

    expect(view.result.current.documents[0]).toMatchObject({ ...latest, dirty: false })
  })

  it("preserves an existing dirty session during a verified same-workspace OS open", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    bindings.RefreshWorkspace.mockResolvedValue(initial)
    bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openWorkspace()
      await view.result.current.openDocument(document.path)
      view.result.current.updateDocument(document.path, "mine")
    })
    const dirtySession = view.result.current.documents[0]
    const latest = {
      ...document, content: "outside", version: "outside-v2", identity: "outside-id", readOnly: true,
    }
    bindings.OpenFile.mockResolvedValue({
      workspace: initial, document: latest,
      workspaceIdentity: "w-id", documentIdentity: "outside-id",
    })
    bindings.ReadExternalFile.mockResolvedValue(latest)

    await act(async () => { await view.result.current.openFile(document.path) })

    expect(view.result.current.documents[0]).toBe(dirtySession)
    expect(view.result.current.documents[0]).toMatchObject({
      content: "mine", version: document.version, identity: document.identity,
      readOnly: false, dirty: true,
    })
  })

  it("keeps a nested Finder-opened document in the active workspace", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    const nested = { ...document, path: "/w/sub/note.md", readOnly: false }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    bindings.RefreshWorkspace.mockResolvedValue(initial)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({
      workspace: { ...initial, path: "/w/sub" }, document: nested,
      workspaceIdentity: "sub-id", documentIdentity: "nested-id",
    })
    bindings.ReadExternalFile.mockResolvedValue(nested)

    await act(async () => { await view.result.current.openFile(nested.path) })

    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.documents[0]?.path).toBe(nested.path)
    expect(bindings.RefreshWorkspace).toHaveBeenCalledOnce()
    expect(bindings.ReopenWorkspace).toHaveBeenCalledOnce()
  })

  it("uses the active backend mapping for an alias-equivalent Finder path", async () => {
    const initial = { path: "/real/notes", name: "notes", tree: [] }
    const canonical = { ...document, path: "/real/notes/note.md", readOnly: false }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    bindings.RefreshWorkspace.mockResolvedValue(initial)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({
      workspace: { ...initial, path: "/alias" },
      document: { ...canonical, path: "/alias/note.md" },
      workspaceIdentity: "alias-id", documentIdentity: "note-id",
    })
    bindings.ReadExternalFile.mockResolvedValue(canonical)

    await act(async () => { await view.result.current.openFile("/alias/note.md") })

    expect(view.result.current.snapshot?.path).toBe(initial.path)
    expect(view.result.current.documents[0]?.path).toBe(canonical.path)
    expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
  })

  it("does not activate an outside file whose captured identity changed", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({
      workspace: { path: "/other", name: "other", tree: [] },
      document: { ...document, path: "/other/note.md" },
      workspaceIdentity: "other-id", documentIdentity: "old-note-id",
    })
    bindings.ReadExternalFile.mockRejectedValue(new Error('"note.md" is outside the active workspace'))
    bindings.ActivateOpenedFile.mockRejectedValue(new Error('"note.md" changed before the file could be opened'))

    await act(async () => { await view.result.current.openFile("/other/note.md") })

    expect(view.result.current.snapshot?.path).toBe(initial.path)
    expect(view.result.current.documents).toEqual([])
    expect(view.result.current.error).toMatch(/changed before/i)
  })

  it("uses the activated snapshot when an OS file switches workspaces", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    const inspected = { path: "/other", name: "other", tree: [] }
    const activated = { ...inspected, tree: [{ name: "opened.md", path: "/other/opened.md", isDir: false, label: 3 }] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({
      workspace: inspected,
      document: { ...document, path: "/other/opened.md", name: "opened.md", readOnly: false },
      workspaceIdentity: "other-id",
      documentIdentity: "opened-id",
    })
    bindings.ReadExternalFile.mockRejectedValue(new Error('"opened.md" is outside the active workspace'))
    bindings.ActivateOpenedFile.mockResolvedValue({
      workspace: activated,
      document: { ...document, path: "/other/opened.md", name: "opened.md", readOnly: false },
      workspaceIdentity: "other-id",
      documentIdentity: "opened-id",
    })

    await act(async () => { await view.result.current.openFile("/other/opened.md") })

    expect(view.result.current.snapshot).toEqual(activated)
    expect(view.result.current.documents[0]?.path).toBe("/other/opened.md")
    expect(bindings.ActivateOpenedFile).toHaveBeenCalledWith(
      "/other/opened.md", "other-id", "opened-id",
    )
  })
})

/** The switch this path performs is total: ActivateOpenedFile replaces every
    open document with the one being opened, so the guard in front of it is the
    only thing standing between a reader's unsaved work and a file they opened
    from Finder. Eight tests above cover the mechanics of the switch and none
    covered the guard. */
describe("opening an outside file while something is unsaved", () => {
  beforeEach(resetBindings)

  const stage = async () => {
    const initial = { path: "/w", name: "w", tree: [{ name: "mine.md", path: "/w/mine.md", isDir: false, label: 0 }] }
    const activated = { path: "/other", name: "other", tree: [{ name: "opened.md", path: "/other/opened.md", isDir: false, label: 0 }] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(initial))
    bindings.ReopenWorkspace.mockResolvedValue(initial)
    bindings.ReadDocument.mockResolvedValue({ ...document, path: "/w/mine.md", name: "mine.md", readOnly: false })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    await act(async () => { await view.result.current.openDocument("/w/mine.md") })
    await act(async () => { view.result.current.updateDocument("/w/mine.md", "text I have not saved") })

    bindings.OpenFile.mockResolvedValue({
      workspace: { path: "/other", name: "other", tree: [] },
      document: { ...document, path: "/other/opened.md", name: "opened.md", readOnly: false },
      workspaceIdentity: "other-id",
      documentIdentity: "opened-id",
    })
    bindings.ReadExternalFile.mockRejectedValue(new Error('"opened.md" is outside the active workspace'))
    bindings.ActivateOpenedFile.mockResolvedValue({
      workspace: activated,
      document: { ...document, path: "/other/opened.md", name: "opened.md", readOnly: false },
      workspaceIdentity: "other-id",
      documentIdentity: "opened-id",
    })
    return view
  }

  it("asks before switching, and names the document that would be lost", async () => {
    const view = await stage()

    await act(async () => { void view.result.current.openFile("/other/opened.md") })

    expect(view.result.current.unsavedAction?.title).toBe("Save changes before opening this file?")
    expect(view.result.current.unsavedAction?.documentNames).toEqual(["mine.md"])
    expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
  })

  it("keeps the unsaved document when the reader cancels", async () => {
    const view = await stage()
    await act(async () => { void view.result.current.openFile("/other/opened.md") })

    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })

    expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.documents.map((entry) => entry.path)).toEqual(["/w/mine.md"])
    expect(view.result.current.documents[0]?.dirty).toBe(true)
  })

  it("switches once the reader has answered", async () => {
    const view = await stage()
    await act(async () => { void view.result.current.openFile("/other/opened.md") })

    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })

    expect(bindings.ActivateOpenedFile).toHaveBeenCalledWith("/other/opened.md", "other-id", "opened-id")
    expect(view.result.current.snapshot?.path).toBe("/other")
    expect(view.result.current.documents.map((entry) => entry.path)).toEqual(["/other/opened.md"])
  })
})
