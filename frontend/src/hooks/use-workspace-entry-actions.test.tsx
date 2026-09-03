// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, openedWorkspace, resetBindings } from "./use-workspace.test-support"
import type { RenameResult } from "@/types"
import { actionBlockedMessage } from "@/lib/guarded-save-message"

const { useWorkspace } = await import("@/hooks/use-workspace")

const workspace = { path: "/w", name: "w", tree: [] }
const nested = { ...document, path: "/w/folder/note.md", readOnly: false }
const duplicateNames = [
  { ...nested, path: "/w/folder/alpha/shared/note.md" },
  { ...nested, path: "/w/folder/bravo/shared/note.md" },
]
const renamedPath = "/w/renamed/note.md"
const renameResult = {
  workspace,
  oldPath: "/w/folder",
  newPath: "/w/renamed",
  isDir: true,
  applied: true,
} as unknown as RenameResult

async function showDocuments(opened = [nested]) {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockImplementation(async (path: string) => opened.find((entry) => entry.path === path) ?? nested)
  const view = renderHook(() => useWorkspace())
  await act(async () => {
    await view.result.current.openWorkspace()
    for (const entry of opened) await view.result.current.openDocument(entry.path)
  })
  return view
}

const showDocument = () => showDocuments()

describe("entry action serialization", () => {
  beforeEach(resetBindings)

  it("uses the applied create snapshot without a second refresh", async () => {
    const view = await showDocument()
    const created = { ...document, path: "/w/new.md", name: "new.md", content: "", version: "empty" }
    const refreshed = { ...workspace, tree: [{ name: "new.md", path: created.path, isDir: false, label: 0 }] }
    bindings.CreateDocument.mockResolvedValue({
      workspace: refreshed, document: created, applied: true,
    })
    bindings.RefreshWorkspace.mockClear()
    bindings.ReopenWorkspace.mockClear()

    await act(async () => { await view.result.current.createDocument(workspace.path, "new.md") })

    expect(bindings.RefreshWorkspace).not.toHaveBeenCalled()
    expect(bindings.ReopenWorkspace).not.toHaveBeenCalled()
    expect(view.result.current.snapshot).toEqual(refreshed)
  })

  it("keeps the operation queue until an edit made during rename reaches the new path", async () => {
    const view = await showDocument()
    const renaming = deferred<RenameResult>()
    const saving = deferred<typeof nested>()
    bindings.RenameEntry.mockReturnValue(renaming.promise)
    bindings.SaveDocument.mockReturnValue(saving.promise)
    let rename!: Promise<RenameResult>
    act(() => { rename = view.result.current.renameEntry(renameResult.oldPath, "renamed", "entry-id") })
    await waitFor(() => expect(bindings.RenameEntry).toHaveBeenCalledOnce())
    act(() => view.result.current.updateDocument(nested.path, "late edit"))

    const other = { path: "/other", name: "other", tree: [] }
    bindings.OpenWorkspace.mockClear()
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(other))
    bindings.ReopenWorkspace.mockImplementation(async (path: string) => path === other.path ? other : workspace)
    let switching!: Promise<void>
    act(() => { switching = view.result.current.openWorkspace() })
    await act(async () => { renaming.resolve(renameResult) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledWith(
      renamedPath, "late edit", document.version, document.identity,
    ))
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
    act(() => { rename = view.result.current.renameEntry(renameResult.oldPath, "renamed", "entry-id") })
    await waitFor(() => expect(bindings.RenameEntry).toHaveBeenCalledOnce())
    act(() => view.result.current.updateDocument(nested.path, "late edit"))

    const warnedResult = {
      ...renameResult, warning: "The workspace refresh was temporarily unavailable.",
    } as RenameResult
    await act(async () => { renaming.resolve(warnedResult) })

    await expect(rename).resolves.toEqual(warnedResult)
    expect(view.result.current.documents[0]?.path).toBe(renamedPath)
    expect(view.result.current.operationAlert).toMatch(/was renamed.*could not be saved/i)
    expect(view.result.current.operationAlert).toMatch(/refresh was temporarily unavailable/i)
  })

  /** The two pre-flight refusals were the only ones in the app that read like
      log lines: "open documents could not be saved before move", lowercase and
      naming nothing, next to siblings like "“locked.md” could not be saved, so
      it was not duplicated." Reproduced in the running app by dragging a
      read-only document with an unsaved edit: the move was correctly refused,
      and this was the second line the reader got. */
  it.each([
    // Compared against the function, not a phrase: the wording was frozen in
    // four places across two files, so rewording one sentence broke them all
    // while what they check - that the blocker is named and it does not read like
    // a log line - was untouched.
    ["move", (view: Awaited<ReturnType<typeof showDocument>>) => view.result.current.moveEntry("/w/folder", "/w/target", "entry-id", "target-id"), actionBlockedMessage("move", [])],
    ["rename", (view: Awaited<ReturnType<typeof showDocument>>) => view.result.current.renameEntry("/w/folder", "renamed", "entry-id"), actionBlockedMessage("rename", [])],
  ])("names the document that blocked a %s", async (_label, run, outcome) => {
    const view = await showDocument()
    bindings.SaveDocument.mockRejectedValue(new Error(`"${nested.name}" is read-only`))
    act(() => view.result.current.updateDocument(nested.path, "an edit that cannot be saved"))

    await act(async () => { await run(view).catch(() => undefined) })

    await waitFor(() => expect(view.result.current.actionError).toContain(outcome))
    expect(view.result.current.actionError).toContain(nested.name)
    expect(view.result.current.actionError).not.toMatch(/open documents/)
    expect(view.result.current.actionError).not.toMatch(/\bit was\b/i)
  })

  it("uses the shortest unique workspace-relative paths for same-name blockers", async () => {
    const view = await showDocuments(duplicateNames)
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is read-only'))
    act(() => {
      for (const entry of duplicateNames) view.result.current.updateDocument(entry.path, "an edit that cannot be saved")
    })

    await act(async () => {
      await view.result.current.moveEntry("/w/folder", "/w/target", "entry-id", "target-id").catch(() => undefined)
    })

    const refusal = view.result.current.actionError ?? ""
    expect(refusal).toContain("alpha/shared/note.md")
    expect(refusal).toContain("bravo/shared/note.md")
    expect(refusal).not.toContain("/w/")
    expect(refusal).toContain(actionBlockedMessage("move", []))
  })

  /** These three are only ever asked for by their own dialog, which shows the
      refusal beside the field and announces it. Saying it again on the alert strip
      made one refusal two announcements of the same sentence, and left it standing
      above the editor after the dialog was cancelled - measured in the running
      app, "one.md" already exists was still there once the dialog had gone. Move
      and rename are not in this list: a move can start from a drag, which has no
      dialog to speak for it. */
  it.each([
    ["a new document", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.CreateDocument.mockRejectedValue(new Error('"taken.md" already exists'))
      return view.result.current.createDocument("/w", "taken.md")
    }],
    ["a new folder", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.CreateFolder.mockRejectedValue(new Error('"drafts" cannot be created here'))
      return view.result.current.createFolder("/w", "drafts")
    }],
    ["a folder icon", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.SetFolderIcon.mockRejectedValue(new Error("the system refused the icon"))
      return view.result.current.setFolderIcon("/w/folder", "\u{1F4D3}", "folder-id")
    }],
  ])("leaves a refused %s to the dialog that asked for it", async (_label, run) => {
    const view = await showDocument()

    await act(async () => { await expect(run(view)).rejects.toThrow() })

    expect(view.result.current.actionError).toBeNull()
    expect(view.result.current.operationAlert).toBeNull()
  })

  /** The complement of the list above, and the reason the three Finder
      operations are not alike. Setting an icon is asked for by an inline field
      that shows its own refusal, so it stays out of the strip. Assign Color and
      Reset Icon are context-menu items with no field and no dialog: the strip is
      the only thing that can speak for them, and swallowing either leaves the
      reader pressing a menu item that does nothing and says nothing.

      Neither was covered on purpose. Removing the report from Reset Icon left
      all 952 tests passing; removing it from Assign Color failed one test about
      dismissing unrelated failures, which uses it only as a convenient way to
      produce one. Reproduced in the running app on a folder the account cannot
      write: Reset Icon says “marked” cannot have its icon reset and the Icon
      file stays. */
  it.each([
    ["Assign Color", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.SetFinderLabel.mockRejectedValue(new Error('"notes" cannot be labelled'))
      return view.result.current.setFinderLabel("/w/folder", 5, "folder-id")
    }, "cannot be labelled"],
    ["Reset Icon", (view: Awaited<ReturnType<typeof showDocument>>) => {
      bindings.ResetFinderIcon.mockRejectedValue(new Error('"notes" cannot have its icon reset'))
      return view.result.current.resetFinderIcon("/w/folder", "folder-id")
    }, "cannot have its icon reset"],
  ])("reports a refused %s, which has nothing else to say it", async (_label, run, said) => {
    const view = await showDocument()

    await act(async () => { await run(view) })

    await waitFor(() => expect(view.result.current.actionError).toContain(said))
  })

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

