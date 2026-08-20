// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useTrashTarget } from "@/hooks/use-trash-target"
import { deferred, trashIdentity } from "./use-workspace.test-support"
import type { TrashTarget, WorkspaceEntry } from "@/types"

const entry = { name: "note.md", path: "/w/note.md", isDir: false } as WorkspaceEntry

describe("Trash target inspection", () => {
  it("does not open a late target after the workspace changes", async () => {
    const inspection = deferred<TrashTarget | null>()
    const inspect = vi.fn(() => inspection.promise)
    const view = renderHook(
      ({ workspace }) => useTrashTarget(workspace, inspect),
      { initialProps: { workspace: "/w" } },
    )
    act(() => view.result.current.request(entry))

    view.rerender({ workspace: "/other" })
    await act(async () => { inspection.resolve({ entry, identity: trashIdentity }); await inspection.promise })

    expect(view.result.current.target).toBeNull()
  })

  it("clears an inspected target when its dialog closes", async () => {
    const inspect = vi.fn(async () => ({ entry, identity: trashIdentity }))
    const view = renderHook(() => useTrashTarget("/w", inspect))
    act(() => view.result.current.request(entry))
    await act(async () => { await Promise.resolve() })
    expect(view.result.current.target?.identity).toBe(trashIdentity)

    act(() => view.result.current.changeOpen(false))

    expect(view.result.current.target).toBeNull()
  })

  it("clears the prior target immediately and ignores completion after unmount", async () => {
    const later = deferred<TrashTarget | null>()
    const inspect = vi.fn()
      .mockResolvedValueOnce({ entry, identity: trashIdentity })
      .mockReturnValueOnce(later.promise)
    const view = renderHook(() => useTrashTarget("/w", inspect))
    act(() => view.result.current.request(entry))
    await act(async () => { await Promise.resolve() })
    expect(view.result.current.target).not.toBeNull()

    act(() => view.result.current.request(entry))
    expect(view.result.current.target).toBeNull()
    view.unmount()
    await act(async () => { later.resolve({ entry, identity: "late-id" }); await later.promise })
  })
})
