// @vitest-environment jsdom
import { undo } from "@codemirror/commands"
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { recallHistory } from "@/lib/editor-history"
import { bindings, resetBindings } from "./use-workspace.test-support"
import { disk, open, wait } from "./fake-disk.test-support"

const { usePastVersions } = await import("./use-past-versions")

const path = "/w/a.md"
const now = "one\nTWO\nthree\n", before = "one\ntwo\nthree\n"

beforeEach(() => {
  vi.useFakeTimers()
  resetBindings()
  bindings.PastVersions.mockResolvedValue([{ id: "v.md", modifiedAt: 1_700_000_000_000 }])
  bindings.PastVersion.mockResolvedValue(before)
  bindings.KeepVersion.mockResolvedValue(undefined)
})
afterEach(() => { vi.useRealTimers() })

async function start() {
  const workspace = await open({ [path]: now, "/w/b.md": "b" }, path)
  const report = vi.fn(), showList = vi.fn()
  const past = renderHook(() => usePastVersions({ ...workspace.result.current, reportActionError: report }, showList))
  const press = async (action: () => unknown) => {
    await act(async () => { await action(); await vi.dynamicImportSettled() })
    past.rerender()
  }
  const choose = async () => {
    await press(() => past.result.current.list())
    await press(() => past.result.current.choose("v.md"))
  }
  return { workspace, past, press, choose, report, showList, document: () => workspace.result.current.documents.find((item) => item.path === path) }
}

it("shows the chosen version beside the text of now, and writes nothing", async () => {
  const { past, choose, showList, press } = await start()
  await choose()
  expect(showList).toHaveBeenCalledOnce()
  expect(past.result.current.comparison).toMatchObject({ left: { content: before, otherVersion: true }, right: { label: "a.md, now", content: now } })
  await press(() => past.result.current.cancel())
  expect(past.result.current.comparison).toBeNull()
  expect(disk[path].content).toBe(now)
})

it("saves and keeps the text of now before the older one takes its place, as an edit undo takes out", async () => {
  const { workspace, past, press, choose, document } = await start()
  await act(async () => { workspace.result.current.updateDocument(path, `${now}typed\n`) })
  past.rerender()
  await choose()
  bindings.KeepVersion.mockImplementation(async () => { expect(disk[path].content).toBe(`${now}typed\n`) })
  await press(() => past.result.current.restore())
  expect(bindings.KeepVersion).toHaveBeenCalledWith(path)
  expect(document()).toMatchObject({ content: before })
  expect(past.result.current.comparison).toBeNull()
  let undone = ""
  undo({ state: recallHistory(workspace.result.current.sessionIdForPath(path)!, before, "\n")!, dispatch: (change) => { undone = change.state.doc.toString() } })
  expect(undone).toBe(`${now}typed\n`)
  await wait(810)
  expect(disk[path].content).toBe(before)
})

it("leaves the document alone when what it holds cannot be kept", async () => {
  const { past, press, choose, report, document } = await start()
  await choose()
  bindings.KeepVersion.mockRejectedValue("past versions cannot be kept here")
  await press(() => past.result.current.restore())
  expect(document()).toMatchObject({ content: now, dirty: false })
  expect(past.result.current.comparison).not.toBeNull()
  expect(past.result.current.busy).toBe(false)
  expect(report).toHaveBeenCalledOnce()
})

it("goes away with its document leaving the front", async () => {
  const { workspace, past, press, choose } = await start()
  await choose()
  await press(() => workspace.result.current.openDocument("/w/b.md"))
  expect(past.result.current.comparison).toBeNull()
})
