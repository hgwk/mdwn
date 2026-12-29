// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { open } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/** A move by dragging has no dialog, so the strip is all that says it was refused. */
it("still says a move was refused once a file that was being opened is there", async () => {
  const { result } = await open({ "/w/a.md": "one\n", "/w/b.md": "two\n" }, "/w/a.md")
  const read = bindings.ReadDocument.getMockImplementation()!
  let answer = () => {}
  const answered = new Promise<void>((resolve) => { answer = resolve })
  bindings.ReadDocument.mockImplementation(async (path: string) => { await answered; return read(path) })
  bindings.MoveEntry.mockRejectedValue(new Error("the folder is read-only"))
  await act(async () => {
    const opening = result.current.openDocument("/w/b.md")
    await result.current.moveEntry("/w/a.md", "/w/sub", "id", "sub-id").catch(() => {})
    answer()
    await opening
  })
  expect(result.current.documents.map(({ path }) => path)).toContain("/w/b.md")
  expect(result.current.actionError).toContain("read-only")
})
