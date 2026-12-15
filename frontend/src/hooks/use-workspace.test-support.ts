import { act, renderHook } from "@testing-library/react"
import { vi } from "vitest"

export const bindings = {
  ReopenWorkspace: vi.fn(),
  ActivateOpenedWorkspace: vi.fn(),
  RefreshWorkspace: vi.fn(),
  OpenWorkspace: vi.fn(),
  ReadDocument: vi.fn(),
  SaveDocument: vi.fn(),
  CreateDocument: vi.fn(),
  DuplicateDocument: vi.fn(),
  RenameEntry: vi.fn(),
  CreateFolder: vi.fn(),
  MoveEntry: vi.fn(),
  InspectEntry: vi.fn(),
  TrashEntry: vi.fn(),
  SetFinderLabel: vi.fn(),
  SetFolderIcon: vi.fn(),
  ResetFinderIcon: vi.fn(),
  OpenFile: vi.fn(),
  ReadExternalFile: vi.fn(),
  ActivateOpenedFile: vi.fn(),
  ConsumeLaunchPath: vi.fn(),
  QuitApplication: vi.fn(),
  DiskWatchActive: vi.fn(),
}

vi.mock("../../wailsjs/go/main/App", () => bindings)
// The disk watch's event; these tests drive the disk through the bindings.
vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: () => () => {} }))

export const entryIdentity = "entry-id"
export const rootIdentity = "root-id"
export const document = {
  path: "/w/note.md", name: "note.md", content: "on disk", version: "v1",
  identity: entryIdentity,
}
export const trashIdentity = "01020304"
export const workspace = {
  path: "/w", name: "w", identity: rootIdentity, entries: [],
  tree: [{
    name: document.name, path: document.path, relative: document.name,
    isDir: false, label: 0, identity: entryIdentity,
  }],
}

export function openedWorkspace<T>(snapshot: T, workspaceIdentity = `workspace:${String((snapshot as { path?: string }).path)}`) {
  return { workspace: snapshot, workspaceIdentity }
}

export function resetBindings() {
  localStorage.clear()
  for (const binding of Object.values(bindings)) binding.mockReset()
  bindings.RefreshWorkspace.mockResolvedValue(workspace)
  bindings.DiskWatchActive.mockResolvedValue(false)
  bindings.ActivateOpenedWorkspace.mockImplementation(async (path: string, workspaceIdentity: string) => (
    openedWorkspace(await bindings.ReopenWorkspace(path), workspaceIdentity)
  ))
}

export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

export async function openDocument(useWorkspace: () => any) {
  bindings.ReadDocument.mockResolvedValue({ ...document })
  const view = renderHook(() => useWorkspace())
  await act(async () => {
    await view.result.current.openDocument(document.path)
  })
  await act(async () => {
    view.result.current.updateDocument(document.path, "edited in memory")
  })
  return view
}
