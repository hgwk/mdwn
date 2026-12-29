// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { editorPositionOf, forgetEditorPositions, rememberEditorPosition } from "@/lib/editor-position"
import { moveTab } from "@/lib/tab-order"
import { bindings, deferred, openedWorkspace, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")
const { useWorkspaceSession } = await import("@/hooks/use-workspace-session")

const entry = (path: string) => ({ name: path.split("/").at(-1)!, path, relative: path.slice(3), isDir: false, label: 0 })
const folder = (...paths: string[]) => ({ path: "/w", name: "w", identity: "w-id", tree: paths.map(entry) })
const [a, b, c] = ["/w/a.md", "/w/b.md", "/w/c.md"]
const read = async (path: string) => ({ path, name: path.split("/").at(-1)!, content: `text of ${path}`, version: "v1", identity: path, readOnly: false })

const launch = () => renderHook(() => {
  const workspace = useWorkspace()
  useWorkspaceSession(workspace)
  return workspace
})
type View = ReturnType<typeof launch>
const tabs = (view: View) => view.result.current.documents.map((document) => document.path)
const open = async (view: View, ...paths: string[]) => {
  for (const path of paths) await act(async () => { await view.result.current.openDocument(path) })
}

/** A run that opened a, b and c, went back to b, and ended. */
async function endedRun() {
  const view = launch()
  await waitFor(() => expect(view.result.current.snapshot).not.toBeNull())
  await open(view, a, b, c, b)
  return view
}

describe("the tabs a folder had open", () => {
  beforeEach(() => {
    resetBindings()
    forgetEditorPositions()
    localStorage.setItem("mdwn.recent-workspace", "/w")
    bindings.ReopenWorkspace.mockResolvedValue(folder(a, b, c))
    bindings.ReadDocument.mockImplementation(read)
  })

  it("come back at the next launch, in order, with the same one in front", async () => {
    (await endedRun()).unmount()
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([a, b, c]))
    expect(next.result.current.activePath).toBe(b)
    expect(next.result.current.documents.every((document) => !document.dirty)).toBe(true)
  })

  it("come back with the caret and the place in each", async () => {
    const first = await endedRun()
    act(() => rememberEditorPosition(first.result.current.sessionIdForPath(b)!, {
      anchor: 7, head: 9, topOffset: 5, scroll: {}, documentLength: 15,
    }))
    first.unmount()
    forgetEditorPositions()
    const next = launch()
    await waitFor(() => expect(tabs(next)).toHaveLength(3))
    expect(editorPositionOf(next.result.current.sessionIdForPath(b)!)).toMatchObject({ anchor: 7, head: 9, topOffset: 5, scroll: null })
    expect(editorPositionOf(next.result.current.sessionIdForPath(a)!)).toBeUndefined()
  })

  it("leave out a document that has gone, without a complaint", async () => {
    (await endedRun()).unmount()
    bindings.ReopenWorkspace.mockResolvedValue(folder(a, c))
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([a, c]))
    expect(next.result.current.activePath).toBe(a)
    expect(next.result.current.error).toBeNull()
  })

  it("do not take the front from a document chosen while they were being read", async () => {
    (await endedRun()).unmount()
    const slow = deferred<void>()
    bindings.ReadDocument.mockImplementation(async (path: string) => {
      if (path === a) await slow.promise
      return read(path)
    })
    const next = launch()
    await waitFor(() => expect(next.result.current.snapshot).not.toBeNull())
    await open(next, c)
    act(() => next.result.current.updateDocument(c, "typed already"))
    await act(async () => slow.resolve())
    await waitFor(() => expect(tabs(next)).toEqual([a, b, c]))
    expect(next.result.current.activePath).toBe(c)
    expect(next.result.current.documents[2].content).toBe("typed already")
  })

  it("belong to their folder, and are there again on coming back to it", async () => {
    const view = await endedRun()
    const other = { path: "/other", name: "other", identity: "o", tree: [] }
    const pick = async (snapshot: { path: string }) => {
      bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(snapshot))
      bindings.ReopenWorkspace.mockResolvedValue(snapshot)
      await act(async () => { await view.result.current.openWorkspace() })
    }
    await pick(other)
    expect(tabs(view)).toEqual([])
    await pick(folder(a, b, c))
    await waitFor(() => expect(tabs(view)).toEqual([a, b, c]))
  })

  it("come back in the order they were put in", async () => {
    const view = await endedRun()
    act(() => { view.result.current.replaceDocuments((current) => moveTab(current, c, 0)) })
    view.unmount()
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([c, a, b]))
  })

  it("stay closed once closed", async () => {
    const view = await endedRun()
    for (const path of [a, b, c]) await act(async () => { await view.result.current.closeDocument(path) })
    view.unmount()
    const next = launch()
    await waitFor(() => expect(next.result.current.snapshot).not.toBeNull())
    await act(async () => {})
    expect(tabs(next)).toEqual([])
  })

  it("are not opened again after a run that ended while opening them", async () => {
    (await endedRun()).unmount()
    localStorage.setItem("mdwn.restoring-tabs", "/w")
    const next = launch()
    await waitFor(() => expect(next.result.current.snapshot).not.toBeNull())
    await act(async () => {})
    expect(tabs(next)).toEqual([])
    expect(localStorage.getItem("mdwn.restoring-tabs")).toBeNull()
  })

  it("survive a stored value that is not one", async () => {
    localStorage.setItem("mdwn.tabs.v1:/w", '{"tabs":[null,{"path":3},{"path":"/w/a.md","anchor":-1}],"active":4}')
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([a]))
  })

  it("keep one that could not be read this time, in its place, for the next launch", async () => {
    (await endedRun()).unmount()
    bindings.ReadDocument.mockImplementation(async (path: string) => {
      if (path === a) throw new Error("the drive is asleep")
      return read(path)
    })
    const failing = launch()
    await waitFor(() => expect(tabs(failing)).toEqual([b, c]))
    await act(async () => { await failing.result.current.closeDocument(c) })
    failing.unmount()

    bindings.ReadDocument.mockImplementation(read)
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([a, b]))
  })

  it("are all kept when none could be read", async () => {
    (await endedRun()).unmount()
    bindings.ReadDocument.mockRejectedValue(new Error("the drive is asleep"))
    const failing = launch()
    await waitFor(() => expect(localStorage.getItem("mdwn.restoring-tabs")).toBeNull())
    await act(async () => {})
    failing.unmount()

    bindings.ReadDocument.mockImplementation(read)
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([a, b, c]))
    expect(next.result.current.activePath).toBe(b)
  })

  it("stay closed when one that could not be read was opened by hand and closed", async () => {
    (await endedRun()).unmount()
    let asleep = true
    bindings.ReadDocument.mockImplementation(async (path: string) => {
      if (path === a && asleep) throw new Error("the drive is asleep")
      return read(path)
    })
    const view = launch()
    await waitFor(() => expect(tabs(view)).toEqual([b, c]))
    asleep = false
    await open(view, a)
    await act(async () => { await view.result.current.closeDocument(a) })
    view.unmount()
    const next = launch()
    await waitFor(() => expect(tabs(next)).toEqual([b, c]))
  })
})

/** Finder can start the app with a document, while the folder of the last run
    and its tabs are coming back. The document asked for is the one in front,
    and none of the tabs are lost, whichever arrives first. */
describe("a document opened from Finder as the tabs come back", () => {
  const fromFinder = (path: string) => {
    const opened = { workspace: folder(a, b, c), document: { path, name: "x", content: "from Finder", version: "v1", identity: path, readOnly: false }, workspaceIdentity: "w-id", documentIdentity: path }
    bindings.OpenFile.mockResolvedValue(opened)
    bindings.ReadExternalFile.mockResolvedValue(opened.document)
    bindings.ActivateOpenedFile.mockResolvedValue(opened)
    bindings.RefreshWorkspace.mockResolvedValue(opened.workspace)
  }
  const stored = (paths: string[], active: string) =>
    localStorage.setItem("mdwn.tabs.v1:/w", JSON.stringify({ tabs: paths.map((path) => ({ path })), active }))
  const storedPaths = () => JSON.parse(localStorage.getItem("mdwn.tabs.v1:/w")!).tabs.map((tab: { path: string }) => tab.path)

  beforeEach(() => {
    resetBindings()
    forgetEditorPositions()
    bindings.ReopenWorkspace.mockResolvedValue(folder(a, b, c))
    bindings.ReadDocument.mockImplementation(read)
  })

  it.each([["one of the tabs", a, [a, b]], ["another document", c, [a, b, c]]])(
    "folder first, tabs still being read: %s is in front", async (_, path, expected) => {
      stored([a, b], b)
      localStorage.setItem("mdwn.recent-workspace", "/w")
      const slow = deferred<void>()
      bindings.ReadDocument.mockImplementation(async (each: string) => { await slow.promise; return read(each) })
      fromFinder(path)
      const view = launch()
      await act(async () => { await view.result.current.openFile(path) })
      expect(view.result.current.activePath).toBe(path)
      await act(async () => slow.resolve())
      await waitFor(() => expect(tabs(view)).toEqual(expected))
      expect(view.result.current.activePath).toBe(path)
      await waitFor(() => expect(storedPaths()).toEqual(expected))
    })

  it("folder first, tabs already back: the document comes to the front", async () => {
    stored([a, b], b)
    localStorage.setItem("mdwn.recent-workspace", "/w")
    const view = launch()
    await waitFor(() => expect(tabs(view)).toEqual([a, b]))
    fromFinder(c)
    await act(async () => { await view.result.current.openFile(c) })
    expect(tabs(view)).toEqual([a, b, c])
    expect(view.result.current.activePath).toBe(c)
  })

  it.each([["one of the tabs", a, [a, b]], ["another document", c, [a, b, c]]])(
    "document first: its folder's tabs come back around %s", async (_, path, expected) => {
      stored([a, b], b)
      fromFinder(path)
      const view = launch()
      await act(async () => { await view.result.current.openFile(path) })
      await waitFor(() => expect(tabs(view)).toEqual(expected))
      expect(view.result.current.activePath).toBe(path)
      await waitFor(() => expect(storedPaths()).toEqual(expected))
    })

  it("in another folder: the last folder's tabs are still stored for it", async () => {
    stored([a, b], b)
    localStorage.setItem("mdwn.recent-workspace", "/w")
    fromFinder("/x/z.md")
    bindings.ReadExternalFile.mockRejectedValue(new Error('"z.md" is outside the active workspace'))
    bindings.ActivateOpenedFile.mockResolvedValue({
      workspace: { path: "/x", name: "x", identity: "x", tree: [entry("/x/z.md")] },
      document: await read("/x/z.md"), workspaceIdentity: "x", documentIdentity: "z",
    })
    const view = launch()
    await act(async () => { await view.result.current.openFile("/x/z.md") })
    await waitFor(() => expect(tabs(view)).toEqual(["/x/z.md"]))
    expect(storedPaths()).toEqual([a, b])
  })
})
