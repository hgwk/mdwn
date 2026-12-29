// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { disk, look, moveOnDisk, open, wait, writes } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

describe("a file another program moves or deletes", () => {
  beforeEach(() => { vi.useFakeTimers(); resetBindings() })
  // Unmounted, or an earlier test's window saves into the next one's disk.
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("is followed by its open document, and edits go to it", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    const session = view.result.current.sessionIdForPath("/w/a.md")

    moveOnDisk("/w/a.md", "/w/sub/b.md")
    await look()

    expect(view.result.current.documents).toMatchObject([{ path: "/w/sub/b.md", name: "b.md", dirty: false }])
    expect(view.result.current.activePath).toBe("/w/sub/b.md")
    // The same open document: its editor, with its undo history, stays.
    expect(view.result.current.sessionIdForPath("/w/sub/b.md")).toBe(session)
    act(() => view.result.current.updateDocument("/w/sub/b.md", "more"))
    await wait(1000)
    expect(disk).toMatchObject({ "/w/sub/b.md": { content: "more" } })
    expect(disk["/w/a.md"]).toBeUndefined()
  })

  it("takes an unsaved edit along, even after its save was refused", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    act(() => view.result.current.updateDocument("/w/a.md", "mine"))
    moveOnDisk("/w/a.md", "/w/b.md")
    await wait(1000)
    expect(view.result.current.saveIssue).toMatchObject({ kind: "missing" })

    await look()
    await wait(1000)

    expect(view.result.current.saveIssue).toBeNull()
    expect(Object.entries(disk).map(([path, file]) => [path, file.content])).toEqual([["/w/b.md", "mine"]])
  })

  it("is followed through a change of case, where the old name still opens it", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    moveOnDisk("/w/a.md", "/w/A.md")
    const read = bindings.ReadDocument.getMockImplementation()!
    bindings.ReadDocument.mockImplementation((path: string) => path === "/w/a.md"
      ? read("/w/A.md").then((found: object) => ({ ...found, path, name: "a.md" })) : read(path))

    await look()

    expect(view.result.current.activePath).toBe("/w/A.md")
  })

  it("is said to be gone with the whole folder, and not when the folder is back", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    const read = bindings.ReadDocument.getMockImplementation()!
    const list = bindings.RefreshWorkspace.getMockImplementation()!
    const unavailable = async () => { throw new Error('workspace folder is unavailable: "w"') }
    bindings.ReadDocument.mockImplementation(unavailable)
    bindings.RefreshWorkspace.mockImplementation(unavailable)
    await look()
    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Not on disk")
    void act(() => { void view.result.current.closeDocument("/w/a.md") })
    await wait(0)
    expect(view.result.current.unsavedAction?.goneNames).toEqual(["a.md"])
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })

    bindings.ReadDocument.mockImplementation(read)
    bindings.RefreshWorkspace.mockImplementation(list)
    await look()
    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Saved")
    expect(view.result.current.saveIssue).toBeNull()
  })

  it("is not followed while a file is still at the old path", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    moveOnDisk("/w/a.md", "/w/a.bak.md")
    disk["/w/a.md"] = { content: "newer", identity: "new" }

    await look()
    await wait(1000)

    expect(view.result.current.documents).toMatchObject([{ path: "/w/a.md", content: "newer" }])
  })

  /** Where a file system gives a deleted file's identity to the next one. */
  it("is not taken for a different file with its identity", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    act(() => view.result.current.updateDocument("/w/a.md", "mine"))
    disk["/w/other.md"] = { content: "unrelated", identity: disk["/w/a.md"].identity }
    delete disk["/w/a.md"]

    await look()
    await wait(1000)

    expect(view.result.current.documents[0].path).toBe("/w/a.md")
    expect(disk["/w/other.md"].content).toBe("unrelated")
  })

  it("is not followed onto a document that is already open", async () => {
    const view = await open({ "/w/a.md": "alpha", "/w/b.md": "beta" }, "/w/b.md", "/w/a.md")
    moveOnDisk("/w/a.md", "/w/b.md")

    await look()

    expect(view.result.current.documents.map((item) => item.path)).toEqual(["/w/b.md", "/w/a.md"])
  })

  it("says it is not on disk, rather than saved, and can be written back", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    delete disk["/w/a.md"]

    await look()

    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Not on disk")
    expect(view.result.current.saveIssue).toMatchObject({ path: "/w/a.md", kind: "missing" })
    await wait(5000)
    expect(writes).toEqual([]) // deleting it was somebody's decision
    await act(async () => { await view.result.current.restoreDocument("/w/a.md") })
    expect(disk["/w/a.md"].content).toBe("alpha")
    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Saved")
  })

  it("is only spoken of while its own document is in front", async () => {
    const view = await open({ "/w/a.md": "alpha", "/w/b.md": "beta" }, "/w/a.md", "/w/b.md")
    delete disk["/w/a.md"]

    await look()

    expect(view.result.current.saveIssue).toBeNull()
    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Not on disk")
  })

  it("shows its text again when it comes back", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    delete disk["/w/a.md"]
    await look()

    disk["/w/a.md"] = { content: "returned", identity: "back" }
    await look()
    await wait(1000)

    expect(view.result.current.documents).toMatchObject([{ content: "returned", dirty: false }])
    expect(view.result.current.saveIssue).toBeNull()
    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Saved")
  })

  it("saves the unsaved edit it was holding when the file itself is put back", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    act(() => view.result.current.updateDocument("/w/a.md", "mine"))
    const original = disk["/w/a.md"]
    delete disk["/w/a.md"]
    await wait(1000)
    expect(view.result.current.saveIssue).toMatchObject({ kind: "missing" })

    disk["/w/a.md"] = original
    await look()
    await wait(1000)

    expect(view.result.current.saveIssue).toBeNull()
    expect(disk["/w/a.md"].content).toBe("mine")
  })

  it("asks which version to keep when it comes back changed under an unsaved edit", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    act(() => view.result.current.updateDocument("/w/a.md", "mine"))
    delete disk["/w/a.md"]
    await wait(1000)

    disk["/w/a.md"] = { content: "theirs", identity: "back" }
    await look()
    await wait(1000)

    expect(view.result.current.saveIssue).toMatchObject({ kind: "conflict", diskContent: "theirs" })
    expect(disk["/w/a.md"].content).toBe("theirs")
  })
})

describe("a file another program writes again with the same text", () => {
  beforeEach(() => { vi.useFakeTimers(); resetBindings() })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("does not stop the save of what is typed afterwards", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    disk["/w/a.md"] = { content: "alpha", identity: "rewritten" }
    await look()

    act(() => view.result.current.updateDocument("/w/a.md", "more"))
    await wait(1000)

    expect(view.result.current.saveIssue).toBeNull()
    expect(disk["/w/a.md"].content).toBe("more")
  })

  it("does not ask when an edit was already waiting: there is nothing to choose between", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    act(() => view.result.current.updateDocument("/w/a.md", "mine"))
    disk["/w/a.md"] = { content: "alpha", identity: "rewritten" }
    await look()
    await wait(2000)

    expect(view.result.current.saveIssue).toBeNull()
    expect(disk["/w/a.md"].content).toBe("mine")
  })
})
