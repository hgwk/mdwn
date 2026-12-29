// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { editorPositionOf, forgetEditorPositions, rememberEditorPosition } from "@/lib/editor-position"
import { bindings, openedWorkspace, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")
const { useClosedTabs } = await import("@/hooks/use-closed-tabs")

const paths = ["/w/a.md", "/w/b.md", "/w/c.md"]
const [a, b, c] = paths
const folder = (listed: string[], path = "/w") => ({
  path, name: "w", identity: path,
  tree: listed.map((each) => ({ name: each.slice(3), path: each, relative: each.slice(3), isDir: false, label: 0 })),
})

async function opened() {
  const view = renderHook(() => {
    const workspace = useWorkspace()
    return { ...workspace, closed: useClosedTabs(workspace) }
  })
  await pick(view, folder(paths))
  for (const path of paths) await act(async () => { await view.result.current.openDocument(path) })
  return view
}
type View = Awaited<ReturnType<typeof opened>>
async function pick(view: { result: { current: { openWorkspace: () => Promise<void> } } }, snapshot: ReturnType<typeof folder>) {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(snapshot))
  bindings.ReopenWorkspace.mockResolvedValue(snapshot)
  await act(async () => { await view.result.current.openWorkspace() })
}
const close = (view: View, path: string) => act(async () => { await view.result.current.closed.close(path) })
const reopen = (view: View, times = 1) => act(async () => {
  await Promise.all(Array.from({ length: times }, () => view.result.current.closed.reopen()))
})
const tabs = (view: View) => view.result.current.documents.map((document) => document.path)

describe("reopening a closed tab", () => {
  beforeEach(() => {
    resetBindings()
    forgetEditorPositions()
    bindings.ReadDocument.mockImplementation(async (path: string) => ({ path, name: path.slice(3), content: "text", version: "v1", identity: path, readOnly: false }))
  })

  it("puts it back where it was, in front, at the place it was left", async () => {
    const view = await opened()
    rememberEditorPosition(view.result.current.sessionIdForPath(b)!, { anchor: 2, head: 3, topOffset: 1, scroll: null, documentLength: 4 })
    await close(view, b)
    expect(tabs(view)).toEqual([a, c])
    await reopen(view)
    expect(tabs(view)).toEqual(paths)
    expect(view.result.current.activePath).toBe(b)
    expect(editorPositionOf(view.result.current.sessionIdForPath(b)!)).toMatchObject({ anchor: 2, head: 3 })
  })

  it("has what is typed wait for it, and leaves it in its tab when the reader went elsewhere", async () => {
    const view = await opened()
    await close(view, b)
    const read = bindings.ReadDocument.getMockImplementation()!
    let arrive = () => {}
    bindings.ReadDocument.mockImplementation(async (path: string) => { await new Promise<void>((done) => { arrive = done }); return read(path) })
    let done!: Promise<unknown>
    await act(async () => { done = view.result.current.closed.reopen() })
    expect([view.result.current.openingPath, view.result.current.typingWaits]).toEqual([b, true])
    act(() => view.result.current.activateDocument(a))
    await act(async () => { arrive(); await done })
    expect(tabs(view)).toEqual(paths)
    expect([view.result.current.activePath, view.result.current.openingPath]).toEqual([a, null])
  })

  it("goes back through them, last closed first, however fast it is asked", async () => {
    const view = await opened()
    for (const path of paths) await close(view, path)
    await reopen(view, 3)
    expect(tabs(view)).toEqual(paths)
    expect(view.result.current.activePath).toBe(a)
  })

  it("puts several closed together back in their slots", async () => {
    const view = await opened()
    await act(async () => { await view.result.current.closed.close(a, c) })
    expect(tabs(view)).toEqual([b])
    await reopen(view, 2)
    expect(tabs(view)).toEqual(paths)
  })

  it("passes over one that has gone from the folder", async () => {
    const view = await opened()
    await close(view, a)
    await close(view, b)
    bindings.TrashEntry.mockResolvedValue({ applied: true, path: b, workspace: folder([a, c]) })
    await act(async () => { await view.result.current.trashEntry(b, b) })
    await reopen(view)
    expect(tabs(view)).toEqual([a, c])
    expect(view.result.current.error).toBeNull()
  })

  it("passes over one already open again", async () => {
    const view = await opened()
    await close(view, a)
    await close(view, b)
    await act(async () => { await view.result.current.openDocument(b) })
    await reopen(view)
    expect(tabs(view)).toEqual([a, c, b])
  })

  it("does nothing with nothing closed, or for another folder's tabs", async () => {
    const view = await opened()
    await reopen(view)
    expect(tabs(view)).toEqual(paths)
    await close(view, a)
    await pick(view, folder(["/x/z.md"], "/x"))
    await reopen(view)
    expect(tabs(view)).toEqual([])
  })

  it("says why one could not be read", async () => {
    const view = await opened()
    await close(view, a)
    bindings.ReadDocument.mockRejectedValue(new Error("no permission"))
    await reopen(view)
    expect(view.result.current.error).toMatch(/no permission/i)
  })
})

describe("whether there is a tab to reopen", () => {
  beforeEach(() => {
    resetBindings()
    bindings.ReadDocument.mockImplementation(async (path: string) => ({ path, name: path.slice(3), content: "text", version: "v1", identity: path, readOnly: false }))
  })

  it("is said once one is closed, until it is back, however it came back", async () => {
    const view = await opened()
    const can = () => view.result.current.closed.canReopen
    expect(can()).toBe(false)
    await close(view, b)
    expect(can()).toBe(true)
    await reopen(view)
    expect(can()).toBe(false)
    await close(view, c)
    await act(async () => { await view.result.current.openDocument(c) })
    expect(can()).toBe(false)
  })

  it("is not said of another folder's tabs", async () => {
    const view = await opened()
    await close(view, b)
    await pick(view, folder(["/x/a.md"], "/x"))
    expect(view.result.current.closed.canReopen).toBe(false)
  })
})
