// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, document, openedWorkspace, resetBindings } from "./use-workspace.test-support"
import type { RenameResult } from "@/types"

const { useWorkspace } = await import("@/hooks/use-workspace")

const workspace = { path: "/w", name: "w", tree: [] }
const nested = { ...document, path: "/w/folder/note.md", readOnly: false }
const renameResult = {
  workspace,
  oldPath: "/w/folder",
  newPath: "/w/renamed",
  isDir: true,
  applied: true,
} as unknown as RenameResult

async function showDocument() {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockImplementation(async () => nested)
  const view = renderHook(() => useWorkspace())
  await act(async () => {
    await view.result.current.openWorkspace()
    await view.result.current.openDocument(nested.path)
  })
  return view
}

describe("a move that was refused", () => {
  beforeEach(resetBindings)

  /** The exemption above is for the drag, and a move has two doors. Asked for
      through the Move dialog, the refusal was shown beside its field, announced,
      and put on the strip as well - and measured in the running app, moving
      "outer/middle" onto a root that already held a "middle" left "middle"
      already exists standing above the editor after the dialog had gone. The
      same harm the rule was written for. */
  it("leaves a refused move to the dialog when a dialog asked for it", async () => {
    const view = await showDocument()
    bindings.MoveEntry.mockRejectedValue(new Error('"middle" already exists'))

    await act(async () => {
      await expect(
        view.result.current.moveEntry("/w/folder", "/w/target", "entry-id", "target-id", true),
      ).rejects.toThrow()
    })

    expect(view.result.current.actionError).toBeNull()
    expect(view.result.current.operationAlert).toBeNull()
  })

  it("still reports a refused move that no dialog asked for", async () => {
    const view = await showDocument()
    bindings.MoveEntry.mockRejectedValue(new Error('"middle" already exists'))

    await act(async () => {
      await expect(
        view.result.current.moveEntry("/w/folder", "/w/target", "entry-id", "target-id"),
      ).rejects.toThrow()
    })

    expect(view.result.current.actionError).toContain("already exists")
  })

  /** A move that went through and then could not save an edit inside it is not a
      refusal, and the dialog closes on success, so it has nobody else to say it.
      This is what stops the door check from swallowing it. */
  it("reports a move that applied before it failed, dialog or no dialog", async () => {
    const view = await showDocument()
    bindings.MoveEntry.mockResolvedValue({
      ...renameResult, newPath: "/w/target/folder",
      warning: "The folder list could not be read again.",
    })

    await act(async () => {
      await view.result.current.moveEntry("/w/folder", "/w/target", "entry-id", "target-id", true).catch(() => undefined)
    })

    await waitFor(() => expect(view.result.current.operationAlert).toMatch(/could not be read again/))
  })

  /** The same moment as the one the document-open path already answers: the
      backend says an entry "is no longer in this workspace", which means the
      listing the reader is looking at is older than the folder. MDWN has no
      watcher, so that is the ordinary way to find out - and a fresh listing is
      the only thing that fixes their view.

      Measured before this: every one of these five put the refusal in
      actionError with nothing to press, leaving the document-open path as the
      only operation that offered the recovery. */
  it.each([
    ["Rename", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.RenameEntry.mockRejectedValue(new Error('"gone.md" is no longer in this workspace'))
      return view.result.current.renameEntry("/w/folder", "renamed", "entry-id")
    }],
    ["Move", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.MoveEntry.mockRejectedValue(new Error('"gone.md" is no longer in this workspace'))
      return view.result.current.moveEntry("/w/folder", "/w/target", "entry-id", "target-id")
    }],
    ["Assign Color", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.SetFinderLabel.mockRejectedValue(new Error('"gone.md" is no longer in this workspace'))
      return view.result.current.setFinderLabel("/w/folder", 5, "entry-id")
    }],
    ["Reset Icon", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.ResetFinderIcon.mockRejectedValue(new Error('"gone.md" is no longer in this workspace'))
      return view.result.current.resetFinderIcon("/w/folder", "entry-id")
    }],
  ])("offers a fresh folder list when %s finds the entry gone", async (_label, run) => {
    const view = await showDocument()

    await act(async () => { await run(view).catch(() => undefined) })

    await waitFor(() => expect(view.result.current.operationAlertRetryable).toBe(true))
    expect(view.result.current.operationAlert).toMatch(/no longer in this workspace/)
  })

  /** A refusal a fresh listing cannot answer keeps its own report and offers
      nothing, so the button means what it says. */
  it("does not offer one for a refusal the folder list cannot answer", async () => {
    const view = await showDocument()
    bindings.ResetFinderIcon.mockRejectedValue(new Error('"notes" cannot have its icon reset'))

    await act(async () => { await view.result.current.resetFinderIcon("/w/folder", "entry-id").catch(() => undefined) })

    expect(view.result.current.operationAlertRetryable).toBe(false)
    expect(view.result.current.actionError).toMatch(/cannot have its icon reset/)
  })
})
