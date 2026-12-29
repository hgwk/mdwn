// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, open, wait } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/** Asked about a.md, which cannot be saved, as a key lands in b.md. */
async function asked() {
  const { result } = await open({ "/w/a.md": "one", "/w/b.md": "two" }, "/w/a.md", "/w/b.md")
  disk["/w/a.md"].content = "theirs"
  act(() => result.current.updateDocument("/w/a.md", "mine"))
  await wait(900)
  await act(async () => {
    void result.current.quitApplication()
    await vi.advanceTimersByTimeAsync(0)
    result.current.updateDocument("/w/b.md", "two, and more")
  })
  expect(result.current.unsavedAction?.documentNames).toEqual(["a.md"])
  return { result, discard: () => act(async () => { await result.current.resolveUnsavedAction("discard") }) }
}

it("saves an edit the question did not name before going on", async () => {
  const { discard } = await asked()
  await discard()
  expect(bindings.QuitApplication).toHaveBeenCalled()
  expect(disk["/w/b.md"].content).toBe("two, and more")
  expect(disk["/w/a.md"].content).toBe("theirs")
})

it("does not take back what was saved of it while the question was on screen", async () => {
  const { discard } = await asked()
  await wait(900)
  expect(disk["/w/b.md"].content).toBe("two, and more")
  await discard()
  expect(disk["/w/b.md"].content).toBe("two, and more")
})

it("does not go on when that edit cannot be saved", async () => {
  const { result, discard } = await asked()
  disk["/w/b.md"].content = "theirs too"
  await discard()
  expect(bindings.QuitApplication).not.toHaveBeenCalled()
  expect(result.current.documents.map(({ content, dirty }) => [content, dirty])).toEqual([["mine", true], ["two, and more", true]])
  expect(result.current.actionError).toContain("b.md")
})
