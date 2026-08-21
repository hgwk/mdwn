// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, openDocument, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

describe("document intents across asynchronous workspace work", () => {
  beforeEach(resetBindings)

  it("invalidates an old read when the same workspace path is activated again", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    const reading = deferred<typeof document>()
    bindings.ReadDocument.mockReturnValue(reading.promise)
    let opening!: Promise<void>
    act(() => { opening = view.result.current.openDocument(document.path) })

    await act(async () => { await view.result.current.openWorkspace() })
    await act(async () => {
      reading.resolve(document)
      await opening
    })

    expect(view.result.current.snapshot?.path).toBe(workspace.path)
    expect(view.result.current.documents).toEqual([])
  })

  it("keeps a tab when a later open intent arrives during its slow close", async () => {
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValue(saving.promise)
    const view = await openDocument(useWorkspace)
    let closing!: Promise<void>
    act(() => { closing = view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledOnce())

    await act(async () => { await view.result.current.openDocument(document.path) })
    await act(async () => {
      saving.resolve({ ...document, content: "edited in memory", version: "v2" })
      await closing
    })

    expect(view.result.current.documents).toHaveLength(1)
    expect(view.result.current.activePath).toBe(document.path)
  })

  it("treats a retry after a failed read as a new tab-order intent", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    const first = { ...document, path: "/w/first.md", name: "first.md" }
    const second = { ...document, path: "/w/second.md", name: "second.md" }
    bindings.ReadDocument.mockImplementation(async (path: string) => {
      if (path === first.path && bindings.ReadDocument.mock.calls.filter(([called]) => called === path).length === 1) {
        throw new Error("first read failed")
      }
      return path === first.path ? first : second
    })
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })

    await act(async () => { await view.result.current.openDocument(first.path) })
    await act(async () => { await view.result.current.openDocument(second.path) })
    await act(async () => { await view.result.current.openDocument(first.path) })

    expect(view.result.current.documents.map((open) => open.path)).toEqual([second.path, first.path])
  })

  it("keeps click order while parallel reads finish out of order", async () => {
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    const first = { ...document, path: "/w/first.md", name: "first.md" }
    const second = { ...document, path: "/w/second.md", name: "second.md" }
    const firstRead = deferred<typeof first>()
    const secondRead = deferred<typeof second>()
    bindings.ReadDocument.mockImplementation((path: string) => (
      path === first.path ? firstRead.promise : secondRead.promise
    ))
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })

    let openingFirst!: Promise<void>
    let openingSecond!: Promise<void>
    act(() => {
      openingFirst = view.result.current.openDocument(first.path)
      openingSecond = view.result.current.openDocument(second.path)
    })
    await act(async () => { secondRead.resolve(second); await openingSecond })
    await act(async () => { firstRead.resolve(first); await openingFirst })

    expect(view.result.current.documents.map((open) => open.path)).toEqual([first.path, second.path])
  })
})
