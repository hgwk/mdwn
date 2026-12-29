// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, look, open, wait } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

const a = "/w/a.md", b = "/w/b.md"
beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })
type View = Awaited<ReturnType<typeof open>>["result"]
const type = (result: View, path: string, text: string) => act(() => result.current.updateDocument(path, text))
const stopWaiting = (result: View) => act(() => result.current.resolveUnsavedAction("cancel"))

/** The drive under `a` stops answering, for saves asked for from here on. */
function stuck() {
  const save = bindings.SaveDocument.getMockImplementation()!
  const order: string[] = []
  let answer = () => {}
  const answered = new Promise<void>((resolve) => { answer = resolve })
  bindings.SaveDocument.mockImplementation(async (path: string, ...given: unknown[]) => {
    order.push(`asked ${given[0]}`)
    if (path === a) await answered
    const saved = await save(path, ...given)
    order.push(`saved ${given[0]}`)
    return saved
  })
  return { order, answer: () => act(async () => { answer(); await vi.advanceTimersByTimeAsync(0) }) }
}

/** Neither edit could be saved, and the reader chose to discard both and quit,
    then stopped waiting for a save of `a` that was under way. */
async function discardGivenUp() {
  const { result } = await open({ [a]: "a\n", [b]: "b\n" }, a, b)
  const save = bindings.SaveDocument.getMockImplementation()!
  bindings.SaveDocument.mockRejectedValue(new Error("no space left on device"))
  type(result, a, "a, mine\n"); type(result, b, "b, mine\n"); await wait(1000)
  act(() => { void result.current.quitApplication() }); await wait(100)
  expect(result.current.unsavedAction?.documentNames).toEqual(["a.md", "b.md"])
  bindings.SaveDocument.mockImplementation(save)
  const drive = stuck()
  act(() => { void result.current.saveDocument(a) })
  act(() => { void result.current.resolveUnsavedAction("discard") })
  await wait(6000)
  expect(result.current.unsavedAction?.waiting).toBe("can be called off")
  await stopWaiting(result)
  return { result, drive }
}

it("saves the other documents again at once, by itself and when asked", async () => {
  const { result } = await discardGivenUp()
  await act(async () => { await result.current.saveDocument(b) })
  expect(disk[b].content).toBe("b, mine\n")
  type(result, b, "b, mine and more\n"); await wait(1700)
  expect(disk[b].content).toBe("b, mine and more\n")
})

it("sends what was typed since only after the save left under way has answered", async () => {
  const { result, drive } = await discardGivenUp()
  type(result, a, "a, mine, more\n"); await wait(10_000)
  expect(drive.order.filter((step) => step.includes("a,"))).toEqual(["asked a, mine\n"])
  await drive.answer(); await wait(3000)
  expect(drive.order.filter((step) => step.includes("a,")))
    .toEqual(["asked a, mine\n", "saved a, mine\n", "asked a, mine, more\n", "saved a, mine, more\n"])
  expect(disk[a].content).toBe("a, mine, more\n")
  expect(result.current.documents[0].dirty).toBe(false)
  expect(result.current.hasSaveIssue(a)).toBe(false)
  expect(bindings.QuitApplication).not.toHaveBeenCalled()
})

it("does not offer to stop a quit that has been handed over", async () => {
  const { result } = await open({ [a]: "a\n" }, a)
  bindings.QuitApplication.mockImplementation(() => new Promise(() => {}))
  act(() => { void result.current.quitApplication() }); await wait(6000)
  expect(result.current.unsavedAction?.waiting).toBe("under way")
})

/** The file of a document with no edit in it is gone, and the reader answers Save. */
async function writingBack() {
  const { result } = await open({ [a]: "only here\n" }, a)
  delete disk[a]
  await look()
  expect([result.current.isGone(a), result.current.documents[0].dirty]).toEqual([true, false])
  return result
}

it("writes back a file that is gone from under a document with no edit", async () => {
  const result = await writingBack()
  act(() => { void result.current.quitApplication() }); await wait(100)
  await act(() => result.current.resolveUnsavedAction("save"))
  expect(disk[a].content).toBe("only here\n")
  expect(bindings.QuitApplication).toHaveBeenCalledTimes(1)
})

it("can stop waiting for a file being written back, which is saved if it is after all", async () => {
  const result = await writingBack()
  const drive = stuck()
  act(() => { void result.current.quitApplication() }); await wait(100)
  act(() => { void result.current.resolveUnsavedAction("save") }); await wait(6000)
  expect(result.current.unsavedAction?.waiting).toBe("can be called off")
  await stopWaiting(result)
  type(result, a, "only here, more\n")
  await drive.answer(); await wait(3000)
  expect(disk[a].content).toBe("only here, more\n")
  expect(result.current.saveIssue).toBeNull()
  expect(bindings.QuitApplication).not.toHaveBeenCalled()
})
