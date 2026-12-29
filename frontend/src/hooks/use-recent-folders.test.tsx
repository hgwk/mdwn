// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, openedWorkspace, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

const folder = (path: string) => ({ path, name: path.slice(1), identity: path, tree: [] })
const pick = async (view: View, path: string) => {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(folder(path)))
  bindings.ReopenWorkspace.mockResolvedValue(folder(path))
  await act(async () => { await view.result.current.openWorkspace() })
}
const launch = () => renderHook(() => useWorkspace())
type View = ReturnType<typeof launch>
const recent = (view: View) => view.result.current.recentFolders

describe("the folders opened before", () => {
  beforeEach(resetBindings)

  it("are listed newest first, once each, without the one open now", async () => {
    const view = launch()
    for (const path of ["/a", "/b", "/c", "/a"]) await pick(view, path)
    expect(recent(view)).toEqual(["/c", "/b"])
  })

  it("are there at the next launch, ten at most", async () => {
    const first = launch()
    for (let each = 0; each < 14; each += 1) await pick(first, `/f${each}`)
    first.unmount()
    localStorage.removeItem("mdwn.recent-workspace")
    const next = launch()
    expect(recent(next)).toHaveLength(10)
    expect(recent(next)[0]).toBe("/f13")
  })

  it("open when chosen", async () => {
    const view = launch()
    await pick(view, "/a")
    await pick(view, "/b")
    bindings.ReopenWorkspace.mockResolvedValue(folder("/a"))
    await act(async () => { await view.result.current.openRecentFolder("/a") })
    expect(view.result.current.snapshot?.path).toBe("/a")
    expect(recent(view)).toEqual(["/b"])
  })

  it("say so and leave the list when one has gone, with the open folder untouched", async () => {
    const view = launch()
    await pick(view, "/a")
    await pick(view, "/b")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "a"'))
    await act(async () => { await view.result.current.openRecentFolder("/a") })
    expect(view.result.current.snapshot?.path).toBe("/b")
    expect(view.result.current.error).toMatch(/“a” cannot be found.*moved or deleted.*recent folders/)
    expect(recent(view)).toEqual([])
  })

  it("stay when one is on a drive that may be connected again", async () => {
    const view = launch()
    await pick(view, "/Volumes/usb")
    await pick(view, "/b")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "usb"'))
    await act(async () => { await view.result.current.openRecentFolder("/Volumes/usb") })
    expect(view.result.current.error).toMatch(/drive that is not connected/)
    expect(recent(view)).toEqual(["/Volumes/usb"])
  })

  it("ask about unsaved work first, and stay put when told not to go", async () => {
    const view = launch()
    await pick(view, "/a")
    await pick(view, "/b")
    bindings.ReadDocument.mockResolvedValue({ path: "/b/n.md", name: "n.md", content: "x", version: "v", identity: "n", readOnly: false })
    bindings.SaveDocument.mockRejectedValue(new Error("no"))
    await act(async () => { await view.result.current.openDocument("/b/n.md") })
    act(() => view.result.current.updateDocument("/b/n.md", "mine"))
    bindings.ReopenWorkspace.mockClear()
    let going!: Promise<void>
    act(() => { going = view.result.current.openRecentFolder("/a") })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    expect(bindings.ReopenWorkspace).not.toHaveBeenCalled()
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel"); await going })
    expect(view.result.current.snapshot?.path).toBe("/b")
    expect(view.result.current.documents[0].content).toBe("mine")
  })

  it("can be cleared, for good", async () => {
    const view = launch()
    await pick(view, "/a")
    await pick(view, "/b")
    act(() => view.result.current.clearRecentFolders())
    expect(recent(view)).toEqual([])
    view.unmount()
    localStorage.removeItem("mdwn.recent-workspace")
    expect(recent(launch())).toEqual([])
  })

  it("survive a stored value that is not a list of paths", () => {
    localStorage.setItem("mdwn.recent-folders", '[1,"/a",null]')
    expect(recent(launch())).toEqual(["/a"])
    localStorage.setItem("mdwn.recent-folders", "{")
    expect(recent(launch())).toEqual([])
  })
})
