// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { open } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

const [a, b, c, d] = ["/w/a.md", "/w/b.md", "/w/c.md", "/w/d.md"]

describe("closing several documents", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetBindings()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  /** Four tabs, with a and c edited and nothing that can be saved. */
  async function closeThree() {
    const view = await open({ [a]: "a", [b]: "b", [c]: "c", [d]: "d" }, a, b, d, c)
    bindings.SaveDocument.mockRejectedValue(new Error("the document or its folder is read-only"))
    act(() => view.result.current.updateDocument(a, "a, edited"))
    act(() => view.result.current.updateDocument(c, "c, edited"))
    await act(async () => {
      void view.result.current.closeDocuments([a, b, c])
      await vi.advanceTimersByTimeAsync(0)
    })
    return view
  }
  const paths = (view: Awaited<ReturnType<typeof open>>) => view.result.current.documents.map((document) => document.path)

  it("asks once, about every one that cannot be saved, and closes them all", async () => {
    const view = await closeThree()
    expect(view.result.current.unsavedAction).toMatchObject({
      title: "Close 3 documents without saving?", documentNames: ["a.md", "c.md"],
    })
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })
    expect(paths(view)).toEqual([d])
    expect(view.result.current.activePath).toBe(d)
    expect(view.result.current.unsavedAction).toBeNull()
  })

  it("closes none of them when the reader cancels", async () => {
    const view = await closeThree()
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })
    expect(paths(view)).toEqual([a, b, d, c])
    expect(view.result.current.documents[0].content).toBe("a, edited")
  })

  it("saves what can be saved and asks nothing", async () => {
    const view = await open({ [a]: "a", [b]: "b" }, a, b)
    act(() => view.result.current.updateDocument(a, "a, edited"))
    await act(async () => { await view.result.current.closeDocuments([a, b]) })
    expect(paths(view)).toEqual([])
    expect(bindings.SaveDocument).toHaveBeenCalledTimes(1)
  })
})
