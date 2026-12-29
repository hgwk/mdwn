// @vitest-environment jsdom
import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bindings, resetBindings } from "./use-workspace.test-support"
import { disk, look, open, wait, writes } from "./fake-disk.test-support"

const { useKeepBoth } = await import("./use-keep-both")
const { renderHook } = await import("@testing-library/react")

const path = "/w/a.md"
const original = "one\n\ntwo\n\nthree\n"
const mine = "MINE\n\ntwo\n\nthree\n"
const theirs = "one\n\ntwo\n\nTHEIRS\n"
const both = "MINE\n\ntwo\n\nTHEIRS\n"

/** With another question on screen a change elsewhere in the file is not taken
    by itself, and the reader is asked; see outside-beside-edit.test. */
beforeEach(() => {
  vi.useFakeTimers()
  resetBindings()
  document.body.appendChild(document.createElement("div")).setAttribute("role", "alertdialog")
})
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren() })

/** Another program writes the file, in place, as an agent does. */
const writeOnDisk = (content: string) => { disk[path] = { ...disk[path], content } }

async function start(files: Record<string, string> = { [path]: original }, ...paths: string[]) {
  const workspace = await open(files, ...(paths.length ? paths : [path]))
  const keep = renderHook(() => useKeepBoth(workspace.result.current))
  const settle = async (ms = 0) => {
    await wait(ms)
    keep.rerender()
    // The comparison's code arrives by an import, which no timer holds.
    await act(async () => { await vi.dynamicImportSettled() })
    keep.rerender()
  }
  const type = async (content: string) => {
    await act(async () => { workspace.result.current.updateDocument(path, content) })
    await settle(810)
  }
  const press = async (action: "preview" | "keep" | "cancel") => {
    await act(async () => { await keep.result.current[action]() })
    await settle()
  }
  return { workspace, keep, settle, type, press, document: () => workspace.result.current.documents.find((item) => item.path === path) }
}

async function conflicted() {
  const view = await start()
  writeOnDisk(theirs)
  await view.type(mine)
  return view
}

describe("keeping both an unsaved edit and a change on disk", () => {
  it("offers it, and writes nothing until it is chosen", async () => {
    const view = await conflicted()
    expect(view.keep.result.current.offer).toBe("ready")
    await view.press("preview")
    expect(view.keep.result.current.comparison).toEqual({
      left: { label: "Your version", content: mine, path },
      right: { label: "Both changes together", content: both, path, otherVersion: true },
    })
    expect(disk[path].content).toBe(theirs)
    expect(view.document()).toMatchObject({ content: mine, dirty: true })
    await view.press("cancel")
    expect(view.keep.result.current.comparison).toBeNull()
    expect(view.keep.result.current.offer).toBe("ready")
    expect(writes).toEqual([])
  })

  it("writes both once chosen", async () => {
    const view = await conflicted()
    await view.press("preview")
    await view.press("keep")
    expect(disk[path].content).toBe(both)
    expect(view.document()).toMatchObject({ content: both, dirty: false })
    expect(view.workspace.result.current.saveIssue).toBeNull()
    expect(view.keep.result.current).toMatchObject({ offer: null, comparison: null })
  })

  it("asks again, with both changes still apart, when the disk changed once more", async () => {
    const view = await conflicted()
    await view.press("preview")
    writeOnDisk("one\n\ntwo\n\nLATER\n")
    await view.press("keep")
    expect(disk[path].content).toBe("one\n\ntwo\n\nLATER\n")
    expect(view.document()).toMatchObject({ content: mine, dirty: true })
    expect(view.keep.result.current).toMatchObject({ offer: "ready", comparison: null })
    expect(view.workspace.result.current.saveIssue?.detail).toMatch(/changed again/)
    await view.press("preview")
    await view.press("keep")
    expect(disk[path].content).toBe("MINE\n\ntwo\n\nLATER\n")
  })

  it("still knows where the edit began after more typing and more changes on disk", async () => {
    const view = await conflicted()
    writeOnDisk("one\n\ntwo\n\nLATER\n")
    await view.type("MINE MORE\n\ntwo\n\nthree\n")
    await view.press("preview")
    await view.press("keep")
    expect(disk[path].content).toBe("MINE MORE\n\ntwo\n\nLATER\n")
  })

  it("says where they meet instead of offering it", async () => {
    const view = await start()
    writeOnDisk("theirs\n\ntwo\n\nthree\n")
    await view.type(mine)
    expect(view.keep.result.current.offer).toEqual({ overlapLine: 1 })
    await view.press("preview")
    expect(view.keep.result.current.comparison).toBeNull()
  })

  it("keeps the change on disk when the reader typed while both were being written", async () => {
    const view = await conflicted()
    await view.press("preview")
    const save = bindings.SaveDocument.getMockImplementation()!
    bindings.SaveDocument.mockImplementationOnce(async (...args: unknown[]) => {
      const saved = await save(...args)
      view.workspace.result.current.updateDocument(path, "MINE LATE\n\ntwo\n\nthree\n")
      return saved
    })
    await view.press("keep")
    await view.settle(810)
    expect(disk[path].content).toBe(both)
    expect(view.document()).toMatchObject({ content: "MINE LATE\n\ntwo\n\nthree\n", dirty: true })
    expect(view.workspace.result.current.saveIssue?.kind).toBe("conflict")
  })

  it("says how many lines are only on disk, and again when the disk changes", async () => {
    const view = await conflicted()
    expect(view.keep.result.current.removes).toBe(1)
    writeOnDisk(`${theirs}\nmore\n\nand more\n`)
    await look()
    await view.settle()
    expect(view.keep.result.current.removes).toBe(3)
    // What is asked about is what is written over.
    await act(async () => { await view.workspace.result.current.resolveConflict(path, "keepMine") })
    await view.settle()
    expect(disk[path].content).toBe(mine)
    expect(view.keep.result.current.removes).toBe(0)
  })

  it("asks again, with the new number, when the disk is no longer what it said", async () => {
    const view = await conflicted()
    writeOnDisk(`${theirs}\nmore\n`)
    await act(async () => { await view.workspace.result.current.resolveConflict(path, "keepMine") })
    await view.settle()
    expect(disk[path].content).toBe(`${theirs}\nmore\n`)
    expect(view.workspace.result.current.saveIssue?.kind).toBe("conflict")
    expect(view.keep.result.current.removes).toBe(2)
  })

  it("closes what it shows when the reader answers another way or leaves the document", async () => {
    const view = await start({ [path]: original, "/w/b.md": "b\n" }, "/w/b.md", path)
    writeOnDisk(theirs)
    await view.type(mine)
    await view.press("preview")
    await act(async () => { view.workspace.result.current.activateDocument("/w/b.md") })
    await view.settle()
    expect(view.keep.result.current.comparison).toBeNull()
    // Asked from another tab, it shows the document it is about.
    await view.press("preview")
    expect(view.workspace.result.current.activePath).toBe(path)
    expect(view.keep.result.current.comparison).not.toBeNull()
    await act(async () => { await view.workspace.result.current.resolveConflict(path, "useDisk") })
    await view.settle()
    expect(view.keep.result.current).toMatchObject({ offer: null, comparison: null })
  })

  it("puts nothing together for a document that is not on disk, until its file is back", async () => {
    const view = await start()
    const { identity } = disk[path]
    delete disk[path]
    await view.type(mine)
    expect(view.workspace.result.current.saveIssue?.kind).toBe("missing")
    expect(view.keep.result.current.offer).toBeNull()
    disk[path] = { content: theirs, identity: `${identity}-back` }
    await look()
    await view.settle(810)
    await view.press("preview")
    await view.press("keep")
    expect(disk[path].content).toBe(both)
  })
})
