// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { expect, it } from "vitest"

import { useWorkspaceDialogState } from "@/hooks/use-workspace-dialog-state"
import type { WorkspaceEntry } from "@/types"

const entry = { name: "note.md", path: "/w/note.md", isDir: false } as WorkspaceEntry

it("closes path-bearing dialogs after a same-path workspace activation", () => {
  const view = renderHook(
    ({ epoch }) => useWorkspaceDialogState(epoch),
    { initialProps: { epoch: 1 } },
  )
  act(() => {
    view.result.current.setCreateOpen(true)
    view.result.current.setCreateFolderOpen(true)
    view.result.current.setRenamingEntry(entry)
    view.result.current.setMovingEntry(entry)
  })

  view.rerender({ epoch: 2 })

  expect(view.result.current.createOpen).toBe(false)
  expect(view.result.current.createFolderOpen).toBe(false)
  expect(view.result.current.renamingEntry).toBeNull()
  expect(view.result.current.movingEntry).toBeNull()
})
