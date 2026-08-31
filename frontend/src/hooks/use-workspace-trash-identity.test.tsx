// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, openedWorkspace, resetBindings, trashIdentity } from "./use-workspace.test-support"
import type { WorkspaceEntry } from "@/types"

const { useWorkspace } = await import("@/hooks/use-workspace")

const entry = {
  name: "note.md", path: "/w/note.md", relative: "note.md",
  isDir: false, label: 0, identity: trashIdentity,
} as WorkspaceEntry
const workspace = { path: "/w", name: "w", tree: [entry] }

async function showWorkspace() {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  return view
}

describe("Trash entry identity", () => {
  beforeEach(resetBindings)

  it("carries the backend-verified current identity into confirmation", async () => {
    const view = await showWorkspace()
    bindings.InspectEntry.mockResolvedValue("current-id")

    let target: unknown
    await act(async () => { target = await view.result.current.inspectTrashTarget(entry) })

    expect(bindings.InspectEntry).toHaveBeenCalledWith(entry.path, trashIdentity)
    expect(target).toEqual({ entry, identity: "current-id" })
  })

  it("ignores an older inspection when a newer request replaces it", async () => {
    const view = await showWorkspace()
    const first = deferred<string>()
    const second = deferred<string>()
    bindings.InspectEntry.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const oldRequest = view.result.current.inspectTrashTarget(entry)
    const latestRequest = view.result.current.inspectTrashTarget(entry)

    await act(async () => { first.resolve("old-id"); await first.promise })
    await expect(oldRequest).resolves.toBeNull()
    await waitFor(() => expect(bindings.InspectEntry).toHaveBeenCalledTimes(2))
    await act(async () => { second.resolve(trashIdentity); await second.promise })

    await expect(latestRequest).resolves.toEqual({ entry, identity: trashIdentity })
  })

  it("shows an inspection refusal without opening a target", async () => {
    const view = await showWorkspace()
    bindings.InspectEntry.mockRejectedValue(new Error("the item can no longer be inspected"))

    let result: unknown
    await act(async () => { result = await view.result.current.inspectTrashTarget(entry) })

    expect(result).toBeNull()
    await waitFor(() => expect(view.result.current.actionError).toMatch(/can no longer be inspected/i))
  })

  it("refuses a replacement found at the captured path", async () => {
    const view = await showWorkspace()
    bindings.InspectEntry.mockRejectedValue(
      new Error('"note.md" changed before it could be confirmed for Trash'),
    )

    let target: unknown
    await act(async () => { target = await view.result.current.inspectTrashTarget(entry) })

    expect(target).toBeNull()
    expect(view.result.current.actionError).toMatch(/changed before.*Trash/i)
  })

  it("fails closed when the snapshot has no entry identity", async () => {
    const unverified = { ...entry, identity: undefined } as WorkspaceEntry
    const unverifiedWorkspace = { ...workspace, tree: [unverified] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(unverifiedWorkspace))
    bindings.ReopenWorkspace.mockResolvedValue(unverifiedWorkspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })

    let target: unknown
    await act(async () => { target = await view.result.current.inspectTrashTarget(unverified) })

    expect(target).toBeNull()
    expect(bindings.InspectEntry).not.toHaveBeenCalled()
    expect(view.result.current.actionError).toMatch(/could not be verified/i)
  })

  /** A name here comes from whoever wrote the document and can run to the 255
      bytes the filesystem allows, and this is the strip that has been made
      unbounded once before by a name that was really a path.

      Reachable, which is what made it worth fixing: a folder that is readable but
      not searchable - mode 444 - lists its documents while their identities
      cannot be inspected, so the rows appear with no identity at all. Measured in
      the running app on a 243 character name inside such a folder: asking to trash
      it put a 291 character message in the strip. Every other name that reaches
      it is bounded at 48. */
  it("bounds the name it puts in the strip", async () => {
    const longName = `${"quarterly-planning-notes-".repeat(10).slice(0, 240)}.md`
    const unverified = {
      ...entry, name: longName, path: `/w/${longName}`, identity: undefined,
    } as WorkspaceEntry
    const unverifiedWorkspace = { ...workspace, tree: [unverified] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(unverifiedWorkspace))
    bindings.ReopenWorkspace.mockResolvedValue(unverifiedWorkspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })

    await act(async () => { await view.result.current.inspectTrashTarget(unverified) })

    const message = view.result.current.actionError ?? ""
    expect(message).toMatch(/could not be verified/i)
    expect(message.length).toBeLessThan(110)
    expect(message).toContain("\u2026")
  })

  /** The other place the name reaches that strip: the snapshot had an identity,
      and the backend answered with none. Bounding one site and not the other left
      a guard that only looked complete - breaking the second changed no test. */
  it("bounds the name when the backend answers with no identity", async () => {
    const longName = `${"quarterly-planning-notes-".repeat(10).slice(0, 240)}.md`
    const named = { ...entry, name: longName, path: `/w/${longName}` } as WorkspaceEntry
    const namedWorkspace = { ...workspace, tree: [named] }
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(namedWorkspace))
    bindings.ReopenWorkspace.mockResolvedValue(namedWorkspace)
    bindings.InspectEntry.mockResolvedValue("")
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })

    let target: unknown
    await act(async () => { target = await view.result.current.inspectTrashTarget(named) })

    expect(target).toBeNull()
    expect(bindings.InspectEntry).toHaveBeenCalled()
    const message = view.result.current.actionError ?? ""
    expect(message).toMatch(/could not be verified/i)
    expect(message.length).toBeLessThan(110)
  })

  it("keeps the workspace intact when the captured identity no longer matches", async () => {
    const view = await showWorkspace()
    bindings.TrashEntry.mockRejectedValue(new Error("the item changed before it could be moved to Trash"))

    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry(entry.path, trashIdentity) })
    await act(async () => { await expect(trashing).rejects.toThrow(/item changed/i) })

    expect(bindings.TrashEntry).toHaveBeenCalledWith(entry.path, trashIdentity)
    expect(view.result.current.snapshot).toEqual(workspace)
    await waitFor(() => expect(view.result.current.actionError).toMatch(/item changed/i))
  })
})
