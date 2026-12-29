// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { disk, open, wait, writes } from "./fake-disk.test-support"
import { bindings, openedWorkspace, resetBindings } from "./use-workspace.test-support"

type View = Awaited<ReturnType<typeof open>>
const other = { path: "/other", name: "other", identity: "o", tree: [] }

async function edited(files: Record<string, string> = { "/w/a.md": "alpha" }) {
  const view = await open(files, ...Object.keys(files))
  act(() => view.result.current.updateDocument("/w/a.md", "mine"))
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
  bindings.ReopenWorkspace.mockResolvedValue(other)
  return view
}
const start = async (action: () => Promise<unknown>) => { await act(async () => { void action(); await vi.advanceTimersByTimeAsync(0) }) }
const quit = (view: View) => start(() => view.result.current.quitApplication())

/** Before the autosave has come to it. */
describe("leaving a document just typed in", () => {
  beforeEach(() => { vi.useFakeTimers(); resetBindings() })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("saves it and quits, without asking", async () => {
    const view = await edited()
    await quit(view)
    expect(view.result.current.unsavedAction).toBeNull()
    expect(disk["/w/a.md"].content).toBe("mine")
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
  })

  it("saves it and switches folders, without asking", async () => {
    const view = await edited()
    await start(() => view.result.current.openWorkspace())
    expect(view.result.current.unsavedAction).toBeNull()
    expect(disk["/w/a.md"].content).toBe("mine")
    expect(view.result.current.snapshot?.path).toBe("/other")
  })

  it("asks when it could not be saved, and names only that one", async () => {
    const view = await edited({ "/w/a.md": "alpha", "/w/b.md": "beta" })
    act(() => view.result.current.updateDocument("/w/b.md", "mine too"))
    disk["/w/a.md"] = { content: "somebody else's", identity: "new" }
    await quit(view)
    expect(view.result.current.unsavedAction).toMatchObject({ documentNames: ["a.md"] })
    expect(disk["/w/b.md"].content).toBe("mine too")
    expect(disk["/w/a.md"].content).toBe("somebody else's")
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
  })

  it("does not try again what was already stopped, and asks", async () => {
    const view = await edited()
    disk["/w/a.md"] = { content: "somebody else's", identity: "new" }
    await wait(1000)
    const tried = bindings.SaveDocument.mock.calls.length
    await quit(view)
    expect(view.result.current.unsavedAction).toMatchObject({ documentNames: ["a.md"] })
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(tried)
    expect(writes).toEqual([])
  })
})
