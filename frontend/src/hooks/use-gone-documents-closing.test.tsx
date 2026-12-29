// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { disk, look, open, wait } from "./fake-disk.test-support"
import { bindings, openedWorkspace, resetBindings } from "./use-workspace.test-support"

type View = Awaited<ReturnType<typeof open>>
const paths = (view: View) => view.result.current.documents.map((document) => document.path)

/** a.md open with nothing unsaved, and its file deleted by another program. */
async function openThenDeleted(files: Record<string, string> = { "/w/a.md": "alpha" }) {
  const view = await open(files, ...Object.keys(files).reverse())
  delete disk["/w/a.md"]
  await look()
  return view
}
/** Starts what asks, and leaves it asking. */
const start = async (action: () => Promise<unknown>) => { await act(async () => { void action(); await vi.advanceTimersByTimeAsync(0) }) }
const answer = (view: View, choice: "save" | "discard" | "cancel") =>
  act(async () => { await view.result.current.resolveUnsavedAction(choice) })

describe("closing a document whose file is gone", () => {
  beforeEach(() => { vi.useFakeTimers(); resetBindings() })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("asks first, and keeps it when the answer is Cancel", async () => {
    const view = await openThenDeleted()
    await start(() => view.result.current.closeDocument("/w/a.md"))

    expect(view.result.current.unsavedAction).toMatchObject({ title: "Close without saving?", documentNames: [], goneNames: ["a.md"] })
    await answer(view, "cancel")
    expect(paths(view)).toEqual(["/w/a.md"])
    expect(view.result.current.saveStateForPath("/w/a.md")).toBe("Not on disk")
  })

  it("closes without writing on Discard", async () => {
    const view = await openThenDeleted()
    await start(() => view.result.current.closeDocument("/w/a.md"))
    await answer(view, "discard")
    expect(paths(view)).toEqual([])
    expect(disk).toEqual({})
  })

  it("writes the text back on Save, then closes", async () => {
    const view = await openThenDeleted()
    await start(() => view.result.current.closeDocument("/w/a.md"))
    await answer(view, "save")
    expect(disk["/w/a.md"].content).toBe("alpha")
    expect(paths(view)).toEqual([])
  })

  it("does not ask when the file has come back unnoticed", async () => {
    const view = await openThenDeleted()
    disk["/w/a.md"] = { content: "alpha", identity: "back" }
    await start(() => view.result.current.closeDocument("/w/a.md"))
    expect(view.result.current.unsavedAction).toBeNull()
    expect(paths(view)).toEqual([])
  })

  it("does not close over another file that appeared while it was asking", async () => {
    const view = await openThenDeleted()
    await start(() => view.result.current.closeDocument("/w/a.md"))
    disk["/w/a.md"] = { content: "somebody else's", identity: "new" }
    await answer(view, "save")
    expect(paths(view)).toEqual(["/w/a.md"])
    expect(disk["/w/a.md"].content).toBe("somebody else's")
    expect(view.result.current.saveIssue).toMatchObject({ kind: "conflict" })
  })

  it("writes back an unsaved edit of a deleted file on Save", async () => {
    const view = await open({ "/w/a.md": "alpha" }, "/w/a.md")
    act(() => view.result.current.updateDocument("/w/a.md", "mine"))
    delete disk["/w/a.md"]
    await wait(1000)
    await start(() => view.result.current.closeDocument("/w/a.md"))
    expect(view.result.current.unsavedAction).toMatchObject({ documentNames: ["a.md"] })
    await answer(view, "save")
    expect(disk["/w/a.md"].content).toBe("mine")
    expect(paths(view)).toEqual([])
  })

  it("asks once before quitting, naming only what would be lost", async () => {
    const view = await openThenDeleted({ "/w/a.md": "alpha", "/w/b.md": "beta" })
    await start(() => view.result.current.quitApplication())
    expect(view.result.current.unsavedAction).toMatchObject({ documentNames: [], goneNames: ["a.md"] })
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await answer(view, "discard")
    expect(bindings.QuitApplication).toHaveBeenCalledTimes(1)
  })

  it("asks before switching folders", async () => {
    const view = await openThenDeleted()
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace({ path: "/other", name: "other", identity: "o", tree: [] }))
    await start(() => view.result.current.openWorkspace())
    expect(view.result.current.unsavedAction).toMatchObject({ goneNames: ["a.md"] })
    await answer(view, "cancel")
    expect(view.result.current.snapshot?.path).toBe("/w")
  })
})
