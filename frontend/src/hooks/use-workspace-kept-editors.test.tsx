// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { act, renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }))
vi.mock("../../wailsjs/go/main/App", async (original) => Object.fromEntries(
  Object.keys(await original<object>()).map((name) => [name, async () => bindings.answers[name]])))
vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: () => () => {} }))

import { useWorkspace } from "@/hooks/use-workspace"
import { keepHistory, lastSeen } from "@/lib/editor-history"

/** Sixteen of them held sixteen whole listings of folders left behind, for tabs
    that could not come back: each open document of a folder is a new one. */
it("lets go of the editors of a folder that is left", async () => {
  const answerFor = (root: string) => {
    const document = { path: `${root}/a.md`, name: "a.md", content: "x", version: "v", identity: "d", readOnly: false }
    bindings.answers = { DiskWatchActive: true, ReadDocument: document,
      OpenWorkspace: { workspace: { path: root }, workspaceIdentity: root },
      ActivateOpenedWorkspace: { workspace: { path: root, name: root, identity: root, tree: [] } } }
  }
  const view = renderHook(() => useWorkspace())
  answerFor("/one")
  await act(async () => { await view.result.current.openWorkspace() })
  await act(async () => { await view.result.current.openDocument("/one/a.md") })
  const session = view.result.current.sessionIdForPath("/one/a.md")!
  keepHistory(session, "x", "\n", EditorState.create({ doc: "x" }))
  expect(lastSeen(session)).toBe("x")

  answerFor("/two")
  await act(async () => { await view.result.current.openWorkspace() })
  expect(view.result.current.snapshot?.path).toBe("/two")
  expect(lastSeen(session)).toBeUndefined()
})
