// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, resetBindings } from "./use-workspace.test-support"
import type { RenameResult } from "@/types"

const { useWorkspace } = await import("@/hooks/use-workspace")

const workspace = { path: "/w", name: "w", tree: [] }
const nested = { ...document, path: "/w/folder/note.md", readOnly: false }
const renamedPath = "/w/renamed/note.md"
const renameResult = {
  workspace,
  oldPath: "/w/folder",
  newPath: "/w/renamed",
  isDir: true,
} as unknown as RenameResult

async function showDocument() {
  bindings.OpenWorkspace.mockResolvedValue(workspace)
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockResolvedValue(nested)
  const view = renderHook(() => useWorkspace())
  await act(async () => {
    await view.result.current.openWorkspace()
    await view.result.current.openDocument(nested.path)
  })
  return view
}

describe("entry action serialization", () => {
  beforeEach(resetBindings)

  it("keeps the operation queue until an edit made during rename reaches the new path", async () => {
    const view = await showDocument()
    const renaming = deferred<RenameResult>()
    const saving = deferred<typeof nested>()
    bindings.RenameEntry.mockReturnValue(renaming.promise)
    bindings.SaveDocument.mockReturnValue(saving.promise)
    let rename!: Promise<RenameResult>
    act(() => { rename = view.result.current.renameEntry(renameResult.oldPath, "renamed") })
    await waitFor(() => expect(bindings.RenameEntry).toHaveBeenCalledOnce())
    act(() => view.result.current.updateDocument(nested.path, "late edit"))

    const other = { path: "/other", name: "other", tree: [] }
    bindings.OpenWorkspace.mockClear()
    bindings.OpenWorkspace.mockResolvedValue(other)
    bindings.ReopenWorkspace.mockImplementation(async (path: string) => path === other.path ? other : workspace)
    let switching!: Promise<void>
    act(() => { switching = view.result.current.openWorkspace() })
    await act(async () => { renaming.resolve(renameResult) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledWith(renamedPath, "late edit", document.version))
    expect(bindings.OpenWorkspace).not.toHaveBeenCalled()

    await act(async () => {
      saving.resolve({ ...nested, path: renamedPath, content: "late edit", version: "v2" })
      await rename
      await switching
    })
    expect(view.result.current.snapshot?.path).toBe(other.path)
  })

  it("reports a post-rename save failure without pretending the rename failed", async () => {
    const view = await showDocument()
    const renaming = deferred<RenameResult>()
    bindings.RenameEntry.mockReturnValue(renaming.promise)
    bindings.SaveDocument.mockRejectedValue(new Error("new path is locked"))
    let rename!: Promise<RenameResult>
    act(() => { rename = view.result.current.renameEntry(renameResult.oldPath, "renamed") })
    await waitFor(() => expect(bindings.RenameEntry).toHaveBeenCalledOnce())
    act(() => view.result.current.updateDocument(nested.path, "late edit"))

    await act(async () => { renaming.resolve(renameResult) })

    await expect(rename).resolves.toEqual(renameResult)
    expect(view.result.current.documents[0]?.path).toBe(renamedPath)
    expect(view.result.current.actionError).toMatch(/was renamed.*could not be saved/i)
  })

  /** The two pre-flight refusals were the only ones in the app that read like
      log lines: "open documents could not be saved before move", lowercase and
      naming nothing, next to siblings like "“locked.md” could not be saved, so
      it was not duplicated." Reproduced in the running app by dragging a
      read-only document with an unsaved edit: the move was correctly refused,
      and this was the second line the reader got. */
  it.each([
    ["move", (view: Awaited<ReturnType<typeof showDocument>>) => view.result.current.moveEntry("/w/folder", "/w/target"), /it was not moved/],
    ["rename", (view: Awaited<ReturnType<typeof showDocument>>) => view.result.current.renameEntry("/w/folder", "renamed"), /it was not renamed/],
  ])("names the document that blocked a %s", async (_label, run, expected) => {
    const view = await showDocument()
    bindings.SaveDocument.mockRejectedValue(new Error(`"${nested.name}" is read-only`))
    act(() => view.result.current.updateDocument(nested.path, "an edit that cannot be saved"))

    await act(async () => { await run(view).catch(() => undefined) })

    await waitFor(() => expect(view.result.current.actionError).toMatch(expected))
    expect(view.result.current.actionError).toContain(nested.name)
    expect(view.result.current.actionError).not.toMatch(/open documents/)
  })
})
