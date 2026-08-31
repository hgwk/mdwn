// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { actionBusyMessage } from "@/lib/guarded-save-message"
import {
  bindings, deferred, document, openedWorkspace, resetBindings, trashIdentity,
} from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

const entry = {
  name: document.name, path: document.path, relative: document.name,
  isDir: false, label: 0,
}
const workspace = { path: "/w", name: "w", tree: [entry] }

async function cleanDocumentWorkspace() {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockResolvedValue({ ...document, readOnly: false })
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  await act(async () => { await view.result.current.openDocument(document.path) })
  return view
}

describe("clean guarded actions", () => {
  beforeEach(resetBindings)

  it("locks editing while a clean workspace switch is in the backend", async () => {
    const view = await cleanDocumentWorkspace()
    const other = { path: "/other", name: "other", tree: [] }
    const activating = deferred<typeof other>()
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockReturnValue(activating.promise)

    let switching!: Promise<void>
    act(() => { switching = view.result.current.openWorkspace() })
    await waitFor(() => expect(bindings.ActivateOpenedWorkspace).toHaveBeenCalledWith(
      other.path, `workspace:${other.path}`,
    ))

    expect(view.result.current.resolvingUnsaved).toBe(true)
    await act(async () => {
      activating.resolve(other)
      await switching
    })
    expect(view.result.current.resolvingUnsaved).toBe(false)
    expect(view.result.current.snapshot).toEqual(other)
  })

  it("keeps the active backend and documents when the picked folder was replaced", async () => {
    const view = await cleanDocumentWorkspace()
    const selected = { path: "/other", name: "other", tree: [] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(selected, "selected-id"))
    bindings.ActivateOpenedWorkspace.mockRejectedValue(
      new Error('workspace changed before it could be opened: "other"'),
    )

    await act(async () => { await view.result.current.openWorkspace() })

    expect(bindings.ActivateOpenedWorkspace).toHaveBeenCalledWith(selected.path, "selected-id")
    expect(view.result.current.snapshot).toEqual(workspace)
    expect(view.result.current.documents).toHaveLength(1)
    expect(view.result.current.documents[0]?.path).toBe(document.path)
    expect(view.result.current.error).toMatch(/changed before it could be opened/i)
  })

  it("locks editing during clean Trash and refuses another guarded action", async () => {
    const view = await cleanDocumentWorkspace()
    const trashingBackend = deferred<{
      workspace: typeof workspace; path: string; isDir: boolean; applied: boolean
    }>()
    bindings.TrashEntry.mockReturnValue(trashingBackend.promise)
    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry(document.path, trashIdentity) })
    await waitFor(() => expect(bindings.TrashEntry).toHaveBeenCalledOnce())

    expect(view.result.current.resolvingUnsaved).toBe(true)
    await act(async () => { await view.result.current.quitApplication() })
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    expect(view.result.current.actionError).toBe(actionBusyMessage(false))

    await act(async () => {
      trashingBackend.resolve({
        workspace: { ...workspace, tree: [] }, path: document.path, isDir: false, applied: true,
      })
      await trashing
    })
    expect(view.result.current.resolvingUnsaved).toBe(false)
    expect(view.result.current.documents).toEqual([])
  })
})
