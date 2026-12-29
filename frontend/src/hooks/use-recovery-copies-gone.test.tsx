// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { disk, look, moveOnDisk, open, wait } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

const { useRecoveryCopies } = await import("./use-recovery-copies")

/** The window holds the only copy of a document whose file is gone, edited or
    not. A crash took the ones that were not. */
const kept = () => bindings.KeepRecoveryCopy.mock.calls.map(([, edit]) => [edit.path, edit.content])
async function start(files: Record<string, string>, ...paths: string[]) {
  const view = await open(files, ...paths)
  const copies = renderHook(() => useRecoveryCopies(view.result.current))
  // One hook over the other's state: drawn again whenever that one is.
  const settle = async (ms: number) => { copies.rerender(); await wait(ms); copies.rerender(); await wait(0) }
  return { view, settle }
}

beforeEach(() => {
  vi.useFakeTimers()
  resetBindings()
  let made = 0
  bindings.KeepRecoveryCopy.mockReset().mockImplementation(async (id: string) => id || `copy-${made += 1}`)
  bindings.RemoveRecoveryCopy.mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

describe("copies of documents whose file is gone", () => {
  it("keeps the text, and lets it go once the file is back", async () => {
    const { settle } = await start({ "/w/a.md": "only here" }, "/w/a.md")
    const file = disk["/w/a.md"]
    delete disk["/w/a.md"]
    await look()
    await settle(1100)
    expect(kept()).toEqual([["/w/a.md", "only here"]])
    disk["/w/a.md"] = file
    await look()
    await settle(1100)
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it("writes nothing for a file that is away for a moment", async () => {
    const { settle } = await start({ "/w/a.md": "text" }, "/w/a.md")
    const file = disk["/w/a.md"]
    delete disk["/w/a.md"]
    await look()
    await settle(300)
    disk["/w/a.md"] = file
    await look()
    await settle(5000)
    expect(kept()).toEqual([])
  })

  it("keeps none for a file that was only moved", async () => {
    const { settle } = await start({ "/w/a.md": "text" }, "/w/a.md")
    moveOnDisk("/w/a.md", "/w/b.md")
    await look()
    await settle(5000)
    expect(kept()).toEqual([])
  })

  it("lets go of it when the document is closed without being written again", async () => {
    const { view, settle } = await start({ "/w/a.md": "only here" }, "/w/a.md")
    delete disk["/w/a.md"]
    await look()
    await settle(1100)
    await act(async () => { void view.result.current.closeDocument("/w/a.md"); await vi.advanceTimersByTimeAsync(0) })
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })
    await settle(0)
    expect(view.result.current.documents).toEqual([])
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it("does not wait for a pause in another document", async () => {
    const { view, settle } = await start({ "/w/a.md": "only here", "/w/b.md": "b" }, "/w/a.md", "/w/b.md")
    delete disk["/w/a.md"]
    await look()
    await settle(0)
    for (let key = 0; key < 11; key += 1) {
      await act(async () => { view.result.current.updateDocument("/w/b.md", `b${key}`) })
      await settle(100)
    }
    expect(kept()).toEqual([["/w/a.md", "only here"]])
  })

  it("goes on in the same copy when it is edited after", async () => {
    const { view, settle } = await start({ "/w/a.md": "only here" }, "/w/a.md")
    delete disk["/w/a.md"]
    await look()
    await settle(1100)
    await act(async () => { view.result.current.updateDocument("/w/a.md", "and more") })
    await settle(900)
    await settle(1100)
    expect(bindings.KeepRecoveryCopy.mock.calls.at(-1)).toEqual(["copy-1", expect.objectContaining({ content: "and more", base: "only here" })])
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("keeps every open document of a folder that went away, and none once it is back", async () => {
    const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`/w/${i}.md`, `text ${i}`]))
    const { settle } = await start(files, ...Object.keys(files))
    const all = { ...disk }
    for (const path of Object.keys(disk)) delete disk[path]
    await look()
    await settle(1100)
    expect(kept()).toHaveLength(12)
    Object.assign(disk, all)
    await look()
    await settle(1100)
    expect(bindings.RemoveRecoveryCopy).toHaveBeenCalledTimes(12)
  })
})
