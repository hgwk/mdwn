// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, look, open } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/** a.md and b.md open, and the file of b.md deleted by another program, which
    leaves its text in the window alone. */
async function bGone() {
  const { result } = await open({ "/w/a.md": "one", "/w/b.md": "two" }, "/w/a.md", "/w/b.md")
  delete disk["/w/b.md"]
  await look()
  expect(result.current.saveStateForPath("/w/b.md")).toBe("Not on disk")
  const opened = () => result.current.documents.map(({ path, content }) => [path, content])
  const refusal = async (action: () => Promise<unknown>) => {
    let said = ""
    await act(async () => { await action().catch((cause: Error) => { said = cause.message }) })
    return said
  }
  return { result, opened, refusal }
}
const both = [["/w/a.md", "one"], ["/w/b.md", "two"]]
const open_ = "“b.md” is open here. Close it first, or choose another name."

it.each(["b", "b.md", " b "])("does not rename a document to %j, which is open without its file", async (name) => {
  const { result, opened, refusal } = await bGone()
  expect(await refusal(() => result.current.renameEntry("/w/a.md", name, disk["/w/a.md"].identity))).toBe(open_)
  expect(bindings.RenameEntry).not.toHaveBeenCalled()
  expect(opened()).toEqual(both)
})

it("does not make a new document in its place", async () => {
  const { result, opened, refusal } = await bGone()
  expect(await refusal(() => result.current.createDocument("/w", "b"))).toBe(open_)
  expect(bindings.CreateDocument).not.toHaveBeenCalled()
  expect(opened()).toEqual(both)
})

it("does not move a document there, or a folder over the one it was in", async () => {
  const { result, opened, refusal } = await bGone()
  expect(await refusal(() => result.current.moveEntry("/w/sub/b.md", "/w", "id-f", "root"))).toBe(open_)
  expect(await refusal(() => result.current.moveEntry("/v/w", "/", "id-f", "root"))).toContain("is open here.")
  expect(bindings.MoveEntry).not.toHaveBeenCalled()
  expect(opened()).toEqual(both)
})

it("goes on with the open one when a copy is given its name", async () => {
  const { result, opened } = await bGone()
  bindings.DuplicateDocument.mockImplementation(async () => {
    disk["/w/b.md"] = { content: "one", identity: "id-copy" }
    return {
      workspace: await bindings.RefreshWorkspace(), applied: true,
      document: { path: "/w/b.md", name: "b.md", content: "one", version: "v:one", identity: "id-copy", readOnly: false },
    }
  })
  await act(async () => { await result.current.duplicateDocument("/w/a.md") })
  expect(opened().map(([path]) => path)).toEqual(["/w/a.md", "/w/b.md"])
})

it("lets a document change only the case of its own name", async () => {
  const { result, refusal } = await bGone()
  bindings.RenameEntry.mockRejectedValue(new Error("reached"))
  expect(await refusal(() => result.current.renameEntry("/w/a.md", "a", "id-1"))).toBe("reached")
})

it("does not take an edit that arrives in what is going to the Trash with it", async () => {
  const { result } = await open({ "/w/a.md": "one" }, "/w/a.md")
  disk["/w/a.md"].content = "theirs"
  let arrive = () => {}
  let said = ""
  await act(async () => {
    // As a recovery copy does, put back while the file is still being read.
    void result.current.runWorkspaceOperation(async () => {
      await new Promise<void>((resolve) => { arrive = resolve })
      result.current.updateDocument("/w/a.md", "recovered")
    })
    void result.current.trashEntry("/w/a.md", "id-1").catch((cause: Error) => { said = cause.message })
    await vi.advanceTimersByTimeAsync(100)
    arrive()
    await vi.advanceTimersByTimeAsync(100)
  })
  expect(bindings.TrashEntry).not.toHaveBeenCalled()
  expect(said).toBe("Nothing was changed. Left unsaved: a.md")
  expect(result.current.documents.map(({ content }) => content)).toEqual(["recovered"])
})
