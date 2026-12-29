// @vitest-environment jsdom
import { StrictMode } from "react"
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, document, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")
const { useRecoveryCopies } = await import("./use-recovery-copies")
const { useRecoveredEdits } = await import("./use-recovered-edits")

const copy = {
  id: "left", savedAt: 1, path: document.path, workspace: "/w", content: "recovered",
  version: "v1", identity: document.identity,
}
const listing = (...copies: typeof copy[]) => ({ copies, damaged: 0, unreadable: 0, folder: "/support" })

function start() {
  return renderHook(() => {
    const open = useWorkspace()
    return { ...open, recovered: useRecoveredEdits(open, useRecoveryCopies(open)) }
  }, { wrapper: StrictMode })
}
type View = ReturnType<typeof start>
const offered = (view: View) => waitFor(() => expect(view.result.current.recovered.offer).not.toBeNull())
const restore = (view: View) => act(async () => { await view.result.current.recovered.restore() })

beforeEach(() => {
  resetBindings()
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockResolvedValue({ ...document })
  bindings.SaveDocument.mockReturnValue(new Promise(() => {}))
  bindings.KeepRecoveryCopy.mockReset().mockImplementation(async (id: string) => id || "new")
  bindings.RemoveRecoveryCopy.mockReset().mockResolvedValue(undefined)
  bindings.RecoveryCopies.mockReset().mockResolvedValue(listing(copy))
  bindings.RecoveryOriginal.mockReset().mockResolvedValue({ content: "on disk", readable: true, missing: false })
})

describe("edits recovered at launch", () => {
  it("says nothing when there are none", async () => {
    bindings.RecoveryCopies.mockResolvedValue(listing())
    const view = start()
    await act(async () => {})
    expect(view.result.current.recovered).toMatchObject({ offer: null, notice: null })
  })

  it("offers a copy, writing and removing nothing by itself", async () => {
    const view = start()
    await offered(view)
    expect(view.result.current.recovered.offer).toMatchObject({ id: "left", total: 1 })
    expect(bindings.SaveDocument).not.toHaveBeenCalled()
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("drops a copy whose text did reach the disk", async () => {
    bindings.RecoveryOriginal.mockResolvedValue({ content: "recovered", readable: true, missing: false })
    const view = start()
    await waitFor(() => expect(bindings.RemoveRecoveryCopy).toHaveBeenCalledWith("left"))
    expect(view.result.current.recovered.offer).toBeNull()
  })

  it("does not take what is on disk now for the text a recovered edit began from", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed since", version: "v9" })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = start()
    await offered(view)
    await restore(view)
    expect(view.result.current.documents).toEqual([expect.objectContaining({ content: "recovered", version: "v1", dirty: true })])
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(view.result.current.saveIssue).toMatchObject({ kind: "conflict", diskContent: "changed since" })
    expect(view.result.current.saveIssue?.baseContent).toBeUndefined()
  })

  it("knows the text it began from when the copy has it, and gives it to the next copy", async () => {
    bindings.RecoveryCopies.mockResolvedValue(listing({ ...copy, base: "began here" } as typeof copy))
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed since", version: "v9" })
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = start()
    await offered(view)
    await restore(view)
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(view.result.current.saveIssue).toMatchObject({ kind: "conflict", diskContent: "changed since", baseContent: "began here" })
    await waitFor(() => expect(bindings.KeepRecoveryCopy).toHaveBeenCalledWith("left", expect.objectContaining({ version: "v1", base: "began here" })))
  })

  it("restores into its own folder as an unsaved edit, keeping the copy until it is saved", async () => {
    const view = start()
    await offered(view)
    await restore(view)
    expect(bindings.ReopenWorkspace).toHaveBeenCalledWith("/w")
    expect(view.result.current.activePath).toBe(document.path)
    expect(view.result.current.documents).toEqual([expect.objectContaining({ content: "recovered", version: "v1", dirty: true })])
    expect(view.result.current.recovered.offer).toBeNull()
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "recovered", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(bindings.RemoveRecoveryCopy).toHaveBeenCalledWith("left"))
  })

  it("meets a file changed since as a conflict rather than writing over it", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "newer", version: "v9", identity: "id9" })
    const view = start()
    await offered(view)
    await restore(view)
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(document.path, "recovered", "v1", document.identity)
    expect(view.result.current.conflict?.diskContent).toBe("newer")
  })

  it("restores a document that is gone, for the reader to save again", async () => {
    bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer in this workspace'))
    const view = start()
    await offered(view)
    await restore(view)
    expect(view.result.current.documents).toEqual([
      expect.objectContaining({ name: "note.md", content: "recovered", version: "v1", dirty: true }),
    ])
  })

  it.each([
    ["the text it began from", { ...copy, base: "began here" }, "began here"],
    ["its own text, when nothing else is known", copy, "recovered"],
  ])("goes back to %s when discarded while being written again, and never to nothing", async (_name, left, text) => {
    bindings.RecoveryCopies.mockResolvedValue(listing(left))
    bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer in this workspace'))
    const view = start()
    await offered(view)
    await restore(view)
    expect(view.result.current.documents[0]).toMatchObject({ content: "recovered", dirty: true })
    // Being written again as the tab is closed, and there by the time of the answer.
    let written = (_: object) => {}
    bindings.SaveDocument.mockReset().mockRejectedValueOnce(new Error('"note.md" is no longer on disk'))
    await act(async () => { await view.result.current.saveDocument(document.path) })
    bindings.SaveDocument.mockReset().mockReturnValueOnce(new Promise((resolve) => { written = resolve }))
      .mockImplementation(async (path: string, content: string) => ({ ...document, path, content, version: "v3" }))
    act(() => { void view.result.current.restoreDocument(document.path) })
    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { written({ ...document, content: "recovered", version: "v2" }) })
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })
    expect(bindings.SaveDocument.mock.calls.map(([, content]) => content)).toEqual(["recovered", ...(text === "recovered" ? [] : [text])])
  })

  it("does not pass its own text off as what it began from, which would lose it to the disk's", async () => {
    bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer in this workspace'))
    const view = start()
    await offered(view)
    await restore(view)
    expect(view.result.current.editBase(document.path)).toBeUndefined()
  })

  it("is asked about when the folder is changed while it is being put back", async () => {
    const view = start()
    await offered(view)
    await act(async () => { await view.result.current.openRecentFolder("/w") })
    let answer = (_: typeof document) => {}
    bindings.ReadDocument.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    let activate = (_: typeof workspace) => {}
    bindings.ReopenWorkspace.mockReturnValueOnce(new Promise((resolve) => { activate = resolve }))
    act(() => { void view.result.current.recovered.restore() })
    await act(async () => { void view.result.current.openRecentFolder("/other") })
    await act(async () => { answer({ ...document }) })
    await act(async () => { activate({ ...workspace, path: "/other" }) })
    expect(view.result.current.documents).toEqual([expect.objectContaining({ content: "recovered", dirty: true })])
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("does not put a copy over what has been typed since", async () => {
    const view = start()
    await offered(view)
    await act(async () => { await view.result.current.openRecentFolder("/w") })
    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => { view.result.current.updateDocument(document.path, "typed since") })
    await restore(view)
    expect(view.result.current.documents[0]?.content).toBe("typed since")
    expect(view.result.current.recovered.offer?.refusal).toContain("not on disk")
  })

  it("keeps offering when the folder will not open", async () => {
    bindings.ReopenWorkspace.mockRejectedValue(new Error("workspace folder is unavailable"))
    const view = start()
    await offered(view)
    await restore(view)
    expect(view.result.current.recovered.offer?.refusal).toContain("Compare")
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("compares with the disk as it is now", async () => {
    const view = start()
    await offered(view)
    bindings.RecoveryOriginal.mockResolvedValue({ content: "newer", readable: true, missing: false })
    await act(async () => { await view.result.current.recovered.compare() })
    expect(view.result.current.recovered.comparison).toMatchObject({
      left: { content: "newer" }, right: { content: "recovered" },
    })
    act(() => view.result.current.recovered.stopComparing())
    expect(view.result.current.recovered.comparison).toBeNull()
  })

  it("discards one and goes on to the next", async () => {
    bindings.RecoveryCopies.mockResolvedValue(listing(copy, { ...copy, id: "second", path: "/w/b.md" }))
    const view = start()
    await waitFor(() => expect(view.result.current.recovered.offer?.total).toBe(2))
    await act(async () => { await view.result.current.recovered.discard() })
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["left"]])
    expect(view.result.current.recovered.offer).toMatchObject({ id: "second", total: 1 })
  })

  it("leaves the copies for next time when put off", async () => {
    const view = start()
    await offered(view)
    act(() => view.result.current.recovered.later())
    expect(view.result.current.recovered.offer).toBeNull()
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("says where a damaged copy was put, and still offers the others", async () => {
    bindings.RecoveryCopies.mockResolvedValue({ ...listing(copy), damaged: 1 })
    const view = start()
    await offered(view)
    expect(view.result.current.recovered.notice).toContain("/support")
  })

  it("says when a copy could not be read, and still offers the others", async () => {
    bindings.RecoveryCopies.mockResolvedValue({ ...listing(copy), unreadable: 2 })
    const view = start()
    await offered(view)
    expect(view.result.current.recovered.notice).toBe("2 recovery copies in /support could not be read. MDWN will try again the next time it opens.")
  })
})
