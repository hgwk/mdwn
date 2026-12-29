// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, open, wait } from "./fake-disk.test-support"
import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

const path = "/w/a.md"
beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it("saves what is typed without ever pausing", async () => {
  const { result } = await open({ [path]: "" }, path)
  let text = ""
  for (let key = 0; key < 40; key += 1) {
    act(() => result.current.updateDocument(path, text += "x"))
    await wait(300)
  }
  // Twelve seconds in, no more than the last five are only in the window.
  expect(disk[path].content.length).toBeGreaterThanOrEqual(23)
})

it("moves a document to the Trash once its edit is let go", async () => {
  const { result } = await open({ [path]: "one" }, path)
  disk[path].content = "theirs"
  act(() => result.current.updateDocument(path, "mine"))
  await wait(1700)
  expect(result.current.saveIssue?.kind).toBe("conflict")
  const root = result.current.snapshotRef.current!
  bindings.TrashEntry.mockResolvedValue({ workspace: { ...root, tree: [] }, path, applied: true })
  let outcome = "waiting"
  act(() => { void result.current.trashEntry(path, disk[path].identity).then(() => { outcome = "moved" }, (cause: Error) => { outcome = cause.message }) })
  await wait(100)
  await act(() => result.current.resolveUnsavedAction("discard"))
  await wait(100)
  expect(outcome).toBe("moved")
  expect(result.current.documents).toEqual([])
})

it("does not put back what a file held before the reader typed, as it is opened again", async () => {
  const { result } = await open({ [path]: "one" }, path)
  const listing = deferred<void>()
  bindings.OpenFile.mockResolvedValue({ documentIdentity: disk[path].identity, workspaceIdentity: "" })
  bindings.ReadExternalFile.mockImplementation((asked: string) => bindings.ReadDocument(asked))
  const list = bindings.RefreshWorkspace.getMockImplementation()!
  bindings.RefreshWorkspace.mockImplementationOnce(async () => { await listing.promise; return list() })
  act(() => { void result.current.openFile(path) })
  await wait(10)
  act(() => result.current.updateDocument(path, "one, and more"))
  await wait(900)
  await act(async () => { listing.resolve() })
  expect(result.current.documents[0].content).toBe("one, and more")
  expect(disk[path].content).toBe("one, and more")
})
