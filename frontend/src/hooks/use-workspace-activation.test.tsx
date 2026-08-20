// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, document, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

const picked = { path: "/picked", name: "picked", tree: [] }
const active = { ...picked, tree: [{ name: "latest.md", path: "/picked/latest.md", isDir: false, label: 0 }] }

describe("workspace activation snapshots", () => {
  beforeEach(resetBindings)

  it("uses the snapshot returned by backend activation, not the earlier picker scan", async () => {
    bindings.OpenWorkspace.mockResolvedValue(picked)
    bindings.ReopenWorkspace.mockResolvedValue(active)
    const view = renderHook(() => useWorkspace())

    await act(async () => { await view.result.current.openWorkspace() })

    expect(view.result.current.snapshot).toEqual(active)
  })

  it("refreshes a same-workspace OS file open from the active backend", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    const refreshed = { ...initial, tree: [{ name: "note.md", path: document.path, isDir: false, label: 2 }] }
    bindings.OpenWorkspace.mockResolvedValue(initial)
    bindings.ReopenWorkspace.mockResolvedValueOnce(initial).mockResolvedValueOnce(refreshed)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({ workspace: initial, document: { ...document, readOnly: false } })

    await act(async () => { await view.result.current.openFile(document.path) })

    expect(view.result.current.snapshot).toEqual(refreshed)
    expect(view.result.current.documents[0]?.path).toBe(document.path)
  })

  it("uses the activated snapshot when an OS file switches workspaces", async () => {
    const initial = { path: "/w", name: "w", tree: [] }
    const inspected = { path: "/other", name: "other", tree: [] }
    const activated = { ...inspected, tree: [{ name: "opened.md", path: "/other/opened.md", isDir: false, label: 3 }] }
    bindings.OpenWorkspace.mockResolvedValue(initial)
    bindings.ReopenWorkspace.mockResolvedValueOnce(initial).mockResolvedValueOnce(activated)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.OpenFile.mockResolvedValue({
      workspace: inspected,
      document: { ...document, path: "/other/opened.md", name: "opened.md", readOnly: false },
    })

    await act(async () => { await view.result.current.openFile("/other/opened.md") })

    expect(view.result.current.snapshot).toEqual(activated)
    expect(view.result.current.documents[0]?.path).toBe("/other/opened.md")
  })
})
