// @vitest-environment jsdom
import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => vi.useRealTimers())

const { disk, look, moveOnDisk, open, wait } = await import("./fake-disk.test-support").then((support) => ({
  ...support, disk: () => support.disk,
}))

describe("an edit made while its save is held back", () => {
  it("is saved once the file has been found not to have moved", async () => {
    const { result } = await open({ "/w/a.md": "one", "/w/b.md": "two" }, "/w/a.md")
    // Moved and changed by another program at once: where it went is looked
    // into, on a disk that takes its time, and it is not the same document.
    act(() => result.current.updateDocument("/w/a.md", "one, mine"))
    moveOnDisk("/w/a.md", "/w/moved.md")
    disk()["/w/moved.md"].content = "something else"
    await wait(900)
    expect(result.current.saveIssue?.kind).toBe("missing")

    const read = deferred<never>()
    bindings.ReadDocument.mockImplementationOnce(() => read.promise)
    await look()
    act(() => result.current.updateDocument("/w/a.md", "one, mine, more"))
    await wait(2000)
    await act(async () => { read.reject(new Error("not now")) })
    await wait(2000)

    // Tried again, and said to have failed, with nothing more typed.
    expect(result.current.saveIssue).toMatchObject({ path: "/w/a.md", kind: "missing" })
  })
})
