// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import {
  bindings,
  document,
  resetBindings,
} from "./use-workspace.test-support"

const { useDocumentSessions } = await import("@/hooks/use-document-sessions")

describe("discarding an edit", () => {
  beforeEach(resetBindings)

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
})
