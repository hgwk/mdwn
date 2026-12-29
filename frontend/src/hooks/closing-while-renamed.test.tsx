// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { disk, look, moveOnDisk, open, wait } from "./fake-disk.test-support"
import { resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/** Asked about closing a.md, whose file has moved and is only found under its
    new name while the question is on screen. */
async function asked(...paths: string[]) {
  const view = await open({ "/w/a.md": "alpha", "/w/b.md": "beta", "/w/c.md": "gamma" }, "/w/a.md", "/w/b.md", "/w/c.md")
  act(() => view.result.current.activateDocument("/w/a.md"))
  moveOnDisk("/w/a.md", "/w/moved.md")
  act(() => view.result.current.updateDocument("/w/a.md", "alpha, mine"))
  await wait(900)
  await act(async () => { void view.result.current.closeDocuments(paths); await vi.advanceTimersByTimeAsync(0) })
  expect(view.result.current.unsavedAction?.documentNames).toEqual(["a.md"])
  await look()
  await wait(900)
  expect(view.result.current.documents[0].path).toBe("/w/moved.md")
  const answer = (choice: "discard" | "save") => act(async () => { await view.result.current.resolveUnsavedAction(choice) })
  return { view, answer, tabs: () => view.result.current.documents.map((document) => document.path) }
}

describe("a document renamed outside while the reader is asked about closing it", () => {
  it("is closed by Discard, with the edit out of its file", async () => {
    const { view, answer, tabs } = await asked("/w/a.md")
    await answer("discard")
    await wait(2000)
    expect(tabs()).toEqual(["/w/b.md", "/w/c.md"])
    expect(view.result.current.activePath).toBe("/w/b.md")
    expect(disk["/w/moved.md"].content).toBe("alpha")
  })

  it("is saved and closed by Save", async () => {
    const { answer, tabs } = await asked("/w/a.md")
    await answer("save")
    expect(tabs()).toEqual(["/w/b.md", "/w/c.md"])
    expect(disk["/w/moved.md"].content).toBe("alpha, mine")
  })

  it("is closed with the others asked about", async () => {
    const { view, answer, tabs } = await asked("/w/a.md", "/w/b.md")
    await answer("discard")
    await wait(2000)
    expect(tabs()).toEqual(["/w/c.md"])
    expect(view.result.current.activePath).toBe("/w/c.md")
  })
})
