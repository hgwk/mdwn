import { act, renderHook } from "@testing-library/react"

import { bindings, document, openedWorkspace } from "./use-workspace.test-support"
import type { WorkspaceSnapshot } from "@/types"

const { useWorkspace } = await import("@/hooks/use-workspace")

export const rootIdentity = "root-id"
export const entryIdentity = "entry-id"
export const rootEntry = {
  name: document.name, path: document.path, relative: document.name,
  isDir: false, label: 0, identity: entryIdentity,
}
export const root = { path: "/w", name: "w", tree: [rootEntry], identity: rootIdentity } as unknown as WorkspaceSnapshot
export const warning = "The change was applied, but the workspace refresh was temporarily unavailable."

export async function showWorkspace(snapshot = root) {
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(snapshot))
  bindings.ReopenWorkspace.mockResolvedValue(snapshot)
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  return view
}

export async function showDocument(path = document.path) {
  const view = await showWorkspace()
  bindings.ReadDocument.mockResolvedValue({ ...document, path, name: "note.md", readOnly: false })
  await act(async () => { await view.result.current.openDocument(path) })
  return view
}
