// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, resetBindings } from "./use-workspace.test-support"
const { useDocumentSessions } = await import("@/hooks/use-document-sessions")

describe("remapping document session paths", () => {
  beforeEach(resetBindings)

  it("moves documents, persisted baselines, failures, and conflicts to the new path", async () => {
    const renamed = "/w/renamed.md"
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "outside", version: "v2" })
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }])
      view.result.current.updateDocument(document.path, "mine")
    })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict?.path).toBe(document.path))

    act(() => view.result.current.remapSessionPaths(document.path, renamed, false))

    expect(view.result.current.documents[0]).toMatchObject({ path: renamed, name: "renamed.md" })
    expect(view.result.current.conflict?.path).toBe(renamed)
    expect(view.result.current.saveFailures[renamed]).toContain("changed on disk")
    expect(view.result.current.saveFailures[document.path]).toBeUndefined()
    expect(view.result.current.capturePersisted([renamed])[0]).toMatchObject({ path: renamed, content: "outside" })
    expect(view.result.current.capturePersisted([document.path])[0]).toBeUndefined()
  })

  it("moves missing-file recovery state with a renamed parent folder", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error('"note.md" is no longer on disk'))
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }])
      view.result.current.updateDocument(document.path, "mine")
    })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.missingPath).toBe(document.path))

    act(() => view.result.current.remapSessionPaths("/w", "/moved", true))

    expect(view.result.current.missingPath).toBe("/moved/note.md")
    expect(view.result.current.documents[0]?.path).toBe("/moved/note.md")
  })
})
