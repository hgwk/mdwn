// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, look, open, wait } from "./fake-disk.test-support"
import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const path = "/w/a.md"
/** Asked about quitting over a conflict, whose answer - keep mine - is still
    being written and lands while the question is on screen. */
async function askedWhileWriting() {
  const { result } = await open({ [path]: "one" }, path)
  disk[path] = { ...disk[path], content: "theirs" }
  act(() => result.current.updateDocument(path, "mine"))
  await wait(900)
  const landed = deferred<void>()
  const save = bindings.SaveDocument.getMockImplementation()!
  bindings.SaveDocument.mockImplementationOnce(async (...asked: unknown[]) => { await landed.promise; return save(...asked) })
  act(() => { void result.current.resolveConflict(path, "keepMine") })
  await act(async () => { void result.current.quitApplication(); await vi.advanceTimersByTimeAsync(0) })
  expect(result.current.unsavedAction).not.toBeNull()
  await act(async () => { landed.resolve() })
  expect(disk[path].content).toBe("mine")
  return { discard: () => act(async () => { await result.current.resolveUnsavedAction("discard") }) }
}

it("takes back what was written while the reader was being asked", async () => {
  const { discard } = await askedWhileWriting()
  await discard()
  expect(disk[path].content).toBe("theirs")
})

it("leaves the file to another program that has changed it since", async () => {
  const { discard } = await askedWhileWriting()
  disk[path] = { ...disk[path], content: "mine\nand an agent's line" }
  await look()
  await discard()
  expect(disk[path].content).toBe("mine\nand an agent's line")
  expect(bindings.QuitApplication).toHaveBeenCalled()
})
