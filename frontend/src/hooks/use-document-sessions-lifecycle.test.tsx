// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import {
  bindings,
  deferred,
  document,
  openDocument,
  resetBindings,
} from "./use-workspace.test-support"

const { useDocumentSessions } = await import("@/hooks/use-document-sessions")
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("document-session lifecycle recovery", () => {
  beforeEach(resetBindings)

  it("cleans an active save queue after its document path is remapped", async () => {
    const renamedPath = "/w/renamed.md"
    const firstWrite = deferred<typeof document>()
    bindings.SaveDocument
      .mockImplementationOnce(() => firstWrite.promise)
      .mockResolvedValueOnce({
        ...document,
        path: renamedPath,
        name: "renamed.md",
        content: "edited after rename",
        version: "v3",
      })
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }])
      view.result.current.updateDocument(document.path, "first edit")
    })

    let pendingSave!: Promise<boolean>
    act(() => { pendingSave = view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(1))

    act(() => view.result.current.remapSessionPaths(document.path, renamedPath, false))
    await act(async () => {
      firstWrite.resolve({ ...document, content: "first edit", version: "v2" })
      await pendingSave
    })

    act(() => view.result.current.updateDocument(renamedPath, "edited after rename"))
    await act(async () => { await view.result.current.saveOnce(renamedPath) })

    expect(bindings.SaveDocument).toHaveBeenCalledTimes(2)
    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      renamedPath,
      "edited after rename",
      expect.any(String),
      document.identity,
    )
    expect(view.result.current.documents[0]).toMatchObject({ path: renamedPath, dirty: false })
    expect(view.result.current.saveState).toBe("Saved")
  })

  it.each([
    { issue: "conflict", failure: '"note.md" changed on disk since it was opened' },
    { issue: "missing file", failure: '"note.md" is no longer on disk' },
  ])("clears $issue recovery state after Close and Discard", async ({ issue, failure }) => {
    bindings.SaveDocument.mockRejectedValue(new Error(failure))
    const view = await openDocument(useWorkspace)
    if (issue === "conflict") {
      bindings.ReadDocument.mockResolvedValue({
        ...document,
        content: "changed elsewhere",
        version: "v2",
      })
    }

    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => {
      if (issue === "conflict") expect(view.result.current.conflict?.path).toBe(document.path)
      else expect(view.result.current.missingPath).toBe(document.path)
    })

    let closing!: Promise<void>
    act(() => { closing = view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => {
      await view.result.current.resolveUnsavedAction("discard")
      await closing
    })

    expect(view.result.current.documents).toHaveLength(0)
    expect(view.result.current.conflict).toBeNull()
    expect(view.result.current.missingPath).toBeNull()
    expect(view.result.current.saveFailures[document.path]).toBeUndefined()
    expect(view.result.current.error).toBeNull()
  })

  it("re-reads the file when Use the version on disk is selected", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockResolvedValueOnce({
      ...document,
      content: "first outside edit",
      version: "v2",
    })

    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict?.diskVersion).toBe("v2"))
    bindings.ReadDocument.mockResolvedValueOnce({
      ...document,
      content: "newest outside edit",
      version: "v3",
    })

    await act(async () => { await view.result.current.resolveConflict(document.path, "useDisk") })

    expect(bindings.ReadDocument).toHaveBeenCalledTimes(3)
    expect(bindings.ReadDocument).toHaveBeenLastCalledWith(document.path)
    expect(view.result.current.documents[0]).toMatchObject({
      content: "newest outside edit",
      version: "v3",
      dirty: false,
    })
    expect(view.result.current.conflict).toBeNull()
  })

  it("reports save state for one path without leaking it into another tab", async () => {
    const other = { ...document, path: "/w/other.md", name: "other.md", content: "other" }
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValue(saving.promise)
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([
        { ...document, readOnly: false, dirty: false },
        { ...other, readOnly: false, dirty: false },
      ])
      view.result.current.updateDocument(document.path, "changed")
      void view.result.current.saveOnce(document.path)
    })
    await waitFor(() => expect(view.result.current.saveStateForPath(document.path)).toBe("Saving…"))

    expect(view.result.current.saveStateForPath(other.path)).toBe("Saved")
    await act(async () => { saving.reject(new Error('"note.md" is read-only')) })
    await waitFor(() => expect(view.result.current.saveStateForPath(document.path)).toBe("Save failed"))
    expect(view.result.current.saveStateForPath(other.path)).toBe("Saved")
  })

  it("assigns a multi-document rollback failure to the document that failed", async () => {
    const other = { ...document, path: "/w/other.md", name: "other.md", content: "other", version: "o1" }
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([
      { ...document, readOnly: false, dirty: false },
      { ...other, readOnly: false, dirty: false },
    ]))
    const baseline = view.result.current.capturePersisted([document.path, other.path])
    act(() => {
      view.result.current.updateDocument(document.path, "one changed")
      view.result.current.updateDocument(other.path, "other changed")
    })
    bindings.SaveDocument.mockImplementation(async (path: string, content: string) => ({
      ...(path === document.path ? document : other), path, content, version: path === document.path ? "v2" : "o2",
    }))
    await act(async () => { await view.result.current.saveDocuments([document.path, other.path]) })

    bindings.SaveDocument.mockReset()
    bindings.ReadDocument.mockResolvedValue({ ...other, content: "outside change", version: "o3" })
    bindings.SaveDocument
      .mockResolvedValueOnce({ ...document, content: document.content, version: "v3" })
      .mockRejectedValueOnce(new Error('"other.md" changed on disk since it was opened'))
    await act(async () => {
      await expect(view.result.current.suspendAndRollbackSaves(baseline)).rejects.toThrow(/changed on disk/)
    })

    expect(view.result.current.saveFailures[document.path]).toBeUndefined()
    expect(view.result.current.saveFailures[other.path]).toContain("changed on disk")
    expect(view.result.current.saveIssues.find((issue) => issue.path === other.path)).toMatchObject({
      kind: "conflict", diskContent: "outside change", diskVersion: "o3",
    })
  })

  /** Discard is refused when the state it captured has moved on, which is right,
      and the refusal was written for whoever maintains this: "cannot discard a
      document session that has been replaced". It reaches the reader - the
      unsaved-changes prompt and the strip behind it both show
      displayErrorMessage(cause), which is how "another action is awaiting
      confirmation or still running" turned up inside a trash confirmation. */
  it("refuses a replaced session in the app's voice", async () => {
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
    const baseline = view.result.current.capturePersisted([document.path])
    // Closed and opened again: the path is the same and the session behind it is
    // not, which is exactly what the guard is for.
    act(() => view.result.current.removeDocuments((open) => open.path === document.path))
    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))

    await act(async () => {
      await expect(view.result.current.suspendAndRollbackSaves(baseline)).rejects.toThrow(
        /^Nothing was discarded/,
      )
    })
  })

  it("refuses a discard with nothing to go back to in the app's voice", async () => {
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
    const baseline = view.result.current.capturePersisted(["/w/never-read.md"])

    await act(async () => {
      await expect(view.result.current.suspendAndRollbackSaves(baseline)).rejects.toThrow(
        /^Nothing was discarded/,
      )
    })
  })

  /** The two sentences a reader can be shown from here, in one place with the
      guard's other ones, so this cannot drift back into shorthand. */
  it.each([
    ["a replaced session", (view: ReturnType<typeof renderHook<ReturnType<typeof useDocumentSessions>, unknown>>) => {
      act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
      const baseline = view.result.current.capturePersisted([document.path])
      act(() => view.result.current.removeDocuments((open) => open.path === document.path))
      act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
      return baseline
    }],
    ["nothing to go back to", (view: ReturnType<typeof renderHook<ReturnType<typeof useDocumentSessions>, unknown>>) => {
      act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
      return view.result.current.capturePersisted(["/w/never-read.md"])
    }],
  ])("says %s as a sentence rather than a note to whoever wrote it", async (_label, setUp) => {
    const view = renderHook(() => useDocumentSessions())
    const baseline = setUp(view)

    let message = ""
    await act(async () => {
      await view.result.current.suspendAndRollbackSaves(baseline).catch((cause: Error) => { message = cause.message })
    })

    expect(message).not.toContain("cannot discard")
    expect(message[0]).toBe(message[0].toUpperCase())
    expect(message.endsWith(".")).toBe(true)
  })

  it("rolls a captured discard baseline back at its remapped path", async () => {
    const renamed = "/w/renamed.md"
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
    const baseline = view.result.current.capturePersisted([document.path])
    bindings.SaveDocument.mockResolvedValueOnce({ ...document, content: "changed", version: "v2" })
    act(() => view.result.current.updateDocument(document.path, "changed"))
    await act(async () => { await view.result.current.saveDocument(document.path) })
    act(() => view.result.current.remapSessionPaths(document.path, renamed, false))
    bindings.SaveDocument.mockResolvedValueOnce({ ...document, path: renamed, content: document.content, version: "v3" })

    let resume!: () => void
    await act(async () => { resume = await view.result.current.suspendAndRollbackSaves(baseline) })
    resume()

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      renamed, document.content, "v2", document.identity,
    )
  })

  it("does not replay an old rename over a newly created document at the old path", async () => {
    const renamed = "/w/renamed.md"
    const replacement = { ...document, content: "new file", version: "new-v1" }
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }])
      view.result.current.remapSessionPaths(document.path, renamed, false)
      view.result.current.replaceDocuments((current) => [
        ...current, { ...replacement, readOnly: false, dirty: false },
      ])
    })
    const baseline = view.result.current.capturePersisted([replacement.path])
    act(() => view.result.current.updateDocument(replacement.path, "new file edited"))
    bindings.SaveDocument
      .mockResolvedValueOnce({ ...replacement, content: "new file edited", version: "new-v2" })
      .mockResolvedValueOnce({ ...replacement, version: "new-v3" })
    await act(async () => { await view.result.current.saveDocument(replacement.path) })

    let resume!: () => void
    await act(async () => { resume = await view.result.current.suspendAndRollbackSaves(baseline) })
    resume()

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(
      replacement.path, "new file", "new-v2", replacement.identity,
    )
    expect(bindings.SaveDocument.mock.calls.some(([path]) => path === renamed)).toBe(false)
  })

  it("does not carry an issue into a replacement session with the same path", async () => {
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }])
      view.result.current.updateDocument(document.path, "old session edit")
    })
    bindings.SaveDocument.mockRejectedValueOnce(new Error('"note.md" is read-only'))
    await act(async () => { await view.result.current.saveDocument(document.path) })
    expect(view.result.current.saveIssues).toHaveLength(1)

    act(() => view.result.current.setDocuments([{
      ...document, content: "fresh session", version: "fresh-v1", readOnly: false, dirty: false,
    }]))

    expect(view.result.current.saveIssues).toEqual([])
    expect(view.result.current.hasSaveIssue(document.path)).toBe(false)
    expect(view.result.current.saveState).toBe("Saved")
  })
})
