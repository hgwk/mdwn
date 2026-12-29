// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, open } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

const path = "/w/a.md"
beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/** Closes a document whose save the disk is slow over, and clicks it meanwhile. */
async function clickedWhileClosing(closedAgain: boolean) {
  const { result } = await open({ [path]: "text\n" }, path)
  const save = bindings.SaveDocument.getMockImplementation()!
  let answer = () => {}
  const answered = new Promise<void>((resolve) => { answer = resolve })
  bindings.SaveDocument.mockImplementation(async (...given: unknown[]) => { await answered; return save(...given) })
  act(() => result.current.updateDocument(path, "text, mine\n"))
  await act(async () => {
    const closing = result.current.closeDocument(path)
    await result.current.openDocument(path)
    if (closedAgain) await result.current.closeDocument(path)
    answer()
    await closing
  })
  expect(disk[path].content).toBe("text, mine\n")
  return result.current.documents.map((document) => document.path)
}

it("keeps a document open that was clicked while it was closing", async () => {
  expect(await clickedWhileClosing(false)).toEqual([path])
})

it("closes one that was clicked and then closed again", async () => {
  expect(await clickedWhileClosing(true)).toEqual([])
})
