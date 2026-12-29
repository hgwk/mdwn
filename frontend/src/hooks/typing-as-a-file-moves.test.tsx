// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { resetBindings } from "./use-workspace.test-support"

const { useDocumentSessions } = await import("./use-document-sessions")
const { renderHook } = await import("@testing-library/react")

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/** The editor names the path it was last drawn with, and a key can land before
    it is drawn again. */
it("keeps a key pressed as the document takes on its file's new path", async () => {
  const { result } = renderHook(() => useDocumentSessions())
  act(() => result.current.setDocuments([{ path: "/w/a.md", name: "a.md", content: "one", version: "v1", identity: "1", readOnly: false, dirty: false }]))
  act(() => {
    result.current.remapSessionPaths("/w/a.md", "/w/b.md", false)
    result.current.updateDocument("/w/a.md", "one, and more")
  })
  expect(result.current.documents).toMatchObject([{ path: "/w/b.md", content: "one, and more", dirty: true }])
})
