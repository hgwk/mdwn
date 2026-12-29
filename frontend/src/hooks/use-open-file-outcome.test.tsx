// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { open } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

const outside = {
  workspace: { path: "/x", name: "x", tree: [] }, document: { path: "/x/b.md", name: "b.md", content: "", version: "v" },
  workspaceIdentity: "x-id", documentIdentity: "b-id",
}

/** What the mdwn command is told, when the document is in another folder and
    the one in front holds an edit. */
describe("opening a file from outside the window over an unsaved edit", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetBindings()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  async function askToOpen(save = () => {}) {
    const view = await open({ "/w/a.md": "one" }, "/w/a.md")
    bindings.OpenFile.mockResolvedValue(outside)
    bindings.ReadExternalFile.mockRejectedValue(new Error('"b.md" is outside the active workspace'))
    bindings.ActivateOpenedFile.mockResolvedValue(outside)
    act(() => view.result.current.updateDocument("/w/a.md", "one, edited"))
    save()
    let outcome!: Promise<unknown>
    await act(async () => { outcome = view.result.current.openFile("/x/b.md") })
    return { view, outcome }
  }

  it("says it was cancelled, and leaves the folder as it was", async () => {
    const { view, outcome } = await askToOpen(() => bindings.SaveDocument.mockRejectedValueOnce(new Error("offline")))
    expect(view.result.current.unsavedAction?.documentNames).toEqual(["a.md"])
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })
    expect(await outcome).toEqual({ failure: "it was cancelled in the MDWN window" })
    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.documents[0].content).toBe("one, edited")
  })

  it("opens it although the folder in front is gone", async () => {
    const { view, outcome } = await askToOpen()
    await outcome
    for (const gone of ['workspace folder is unavailable: "x"', 'workspace folder was replaced: "x"']) {
      bindings.ReadExternalFile.mockRejectedValue(new Error(gone))
      let result: unknown
      await act(async () => { result = await view.result.current.openFile("/x/b.md") })
      expect(result).toEqual({ path: "/x/b.md" })
    }
  })

  it("says where it opened once the edit was saved", async () => {
    const { view, outcome } = await askToOpen()
    expect(view.result.current.unsavedAction).toBeNull()
    expect(await outcome).toEqual({ path: "/x/b.md" })
    expect(view.result.current.activePath).toBe("/x/b.md")
  })
})
