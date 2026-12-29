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
  QuitCancelled: vi.fn(),
  DiskWatchActive: vi.fn(),
  KeepRecoveryCopy: vi.fn(),
  RemoveRecoveryCopy: vi.fn(),
  RecoveryCopies: vi.fn(),
  RecoveryOriginal: vi.fn(),
  PastVersions: vi.fn(),
  PastVersion: vi.fn(),
  KeepVersion: vi.fn(),
  TakeCommands: vi.fn(),
  AnswerCommand: vi.fn(),
  CommandDocumentClosed: vi.fn(),
}

vi.mock("../../wailsjs/go/main/App", () => bindings)
/** What listens to the backend's events, for a test that has one arrive. */
export const listeners = new Map<string, () => void>()
vi.mock("../../wailsjs/runtime/runtime", () => ({
  EventsOn: (name: string, listener: () => void) => {
    listeners.set(name, listener)
    return () => { if (listeners.get(name) === listener) listeners.delete(name) }
  },
}))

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
