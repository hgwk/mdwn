// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, resetBindings } from "./use-workspace.test-support"

const { useDocumentSessions } = await import("@/hooks/use-document-sessions")

describe("per-document save state", () => {
  beforeEach(resetBindings)

  it("does not let a background document's edit, save, or failure color the active document", async () => {
    const background = { ...document, path: "/w/background.md", name: "background.md" }
    const saving = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValue(saving.promise)
    const view = renderHook(() => useDocumentSessions())
    act(() => {
      view.result.current.setDocuments([
        { ...document, readOnly: false, dirty: false },
        { ...background, readOnly: false, dirty: false },
      ])
      view.result.current.updateDocument(background.path, "background edit")
    })

    expect(view.result.current.saveStateForPath(document.path)).toBe("Saved")
    expect(view.result.current.saveStateForPath(background.path)).toBe("Edited")
    let request!: Promise<boolean>
    act(() => { request = view.result.current.saveOnce(background.path) })
    await waitFor(() => expect(view.result.current.saveStateForPath(background.path)).toBe("Saving…"))
    expect(view.result.current.saveStateForPath(document.path)).toBe("Saved")

    await act(async () => {
      saving.reject(new Error("background save failed"))
      await request
    })
    expect(view.result.current.saveStateForPath(background.path)).toBe("Save failed")
    expect(view.result.current.saveStateForPath(document.path)).toBe("Saved")
    expect(view.result.current.saveState).toBe("Save failed")
  })
})
