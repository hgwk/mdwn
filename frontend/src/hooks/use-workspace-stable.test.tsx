// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }))
vi.mock("../../wailsjs/go/main/App", async (original) => Object.fromEntries(
  Object.keys(await original<object>()).map((name) => [name, async () => bindings.answers[name]])))
vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: () => () => {} }))

import { useWorkspace } from "@/hooks/use-workspace"

/** The rows of the tree are given these. One that was new at every render drew
    every row again for each key typed: 180ms of it among 5,000 documents. */
it("hands out the same functions after a key is typed", async () => {
  const document = { path: "/w/a.md", name: "a.md", content: "x", version: "v", identity: "d", readOnly: false }
  const tree = [{ path: "/w/a.md", name: "a.md", relative: "a.md", isDir: false, label: 0, identity: "d" }]
  bindings.answers = {
    ReadDocument: document, SaveDocument: document, DiskWatchActive: true,
    OpenFile: { workspaceIdentity: "i", documentIdentity: "d" },
    ActivateOpenedFile: { workspace: { path: "/w", name: "w", identity: "w", tree }, document },
  }
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openFile("/w/a.md") })
  const before = Object.entries(view.result.current).filter(([, value]) => typeof value === "function")
  act(() => view.result.current.updateDocument("/w/a.md", "xy"))
  expect(view.result.current.documents[0].content).toBe("xy")

  const after = view.result.current as Record<string, unknown>
  expect(before.filter(([name, value]) => after[name] !== value).map(([name]) => name)).toEqual([])
})
