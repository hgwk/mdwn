// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useFavoriteEntryActions } from "@/hooks/use-favorite-entry-actions"
import type { RenameResult, WorkspaceEntry } from "@/types"

const result = { oldPath: "/w/a", newPath: "/w/b", isDir: false } as RenameResult

describe("favorite entry action callbacks", () => {
  it("stay stable across an unrelated render and remap successful changes", async () => {
    const remap = vi.fn()
    const move = vi.fn(async () => result)
    const rename = vi.fn(async () => result)
    const view = renderHook(() => useFavoriteEntryActions(remap, move, rename))
    const first = view.result.current

    view.rerender()
    expect(view.result.current.moveAndRemap).toBe(first.moveAndRemap)
    expect(view.result.current.renameAndRemap).toBe(first.renameAndRemap)

    await act(async () => {
      await view.result.current.renameAndRemap({ path: "/w/a", identity: "id" } as unknown as WorkspaceEntry, "b")
    })
    expect(rename).toHaveBeenCalledWith("/w/a", "b", "id")
    expect(remap).toHaveBeenCalledWith(result)
  })
})
