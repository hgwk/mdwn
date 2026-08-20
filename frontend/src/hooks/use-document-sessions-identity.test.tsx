// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, resetBindings } from "./use-workspace.test-support"
const { useDocumentSessions } = await import("@/hooks/use-document-sessions")

/** The editor is rebuilt whenever this number changes, so it answers "is this
    still the same open document?" - not "is this still the same path?". Renaming
    a document you are reading changes its path and nothing else about it. */
describe("an open document's session number", () => {
  beforeEach(resetBindings)

  it("stays the same when the document is renamed under the reader", () => {
    const renamed = "/w/renamed.md"
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
    const before = view.result.current.sessionIdForPath(document.path)

    act(() => view.result.current.remapSessionPaths(document.path, renamed, false))

    expect(before).toBeTypeOf("number")
    expect(view.result.current.sessionIdForPath(renamed)).toBe(before)
    expect(view.result.current.sessionIdForPath(document.path)).toBeUndefined()
  })

  it("stays the same when the document's folder is renamed", () => {
    const nested = { ...document, path: "/w/notes/note.md" }
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([{ ...nested, readOnly: false, dirty: false }]))
    const before = view.result.current.sessionIdForPath(nested.path)

    act(() => view.result.current.remapSessionPaths("/w/notes", "/w/archive", true))

    expect(view.result.current.sessionIdForPath("/w/archive/note.md")).toBe(before)
  })

  /** The other direction matters more: a different document must never inherit
      a number, or the editor would carry one file's undo history into another,
      and open it at the caret the reader left in a different file. */
  it("is a new number for a document opened at a path that was closed", () => {
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.replaceDocuments(() => [{ ...document, readOnly: false, dirty: false }]))
    const before = view.result.current.sessionIdForPath(document.path)

    act(() => { view.result.current.removeDocuments((open) => open.path === document.path) })
    act(() => view.result.current.replaceDocuments(() => [{ ...document, content: "different", readOnly: false, dirty: false }]))

    expect(before).toBeTypeOf("number")
    expect(view.result.current.sessionIdForPath(document.path)).not.toBe(before)
  })

  it("is a new number for every document when another workspace is opened", () => {
    void bindings
    const view = renderHook(() => useDocumentSessions())
    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))
    const before = view.result.current.sessionIdForPath(document.path)

    act(() => view.result.current.setDocuments([{ ...document, readOnly: false, dirty: false }]))

    expect(view.result.current.sessionIdForPath(document.path)).not.toBe(before)
  })
})
