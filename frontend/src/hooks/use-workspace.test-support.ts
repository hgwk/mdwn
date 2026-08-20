import { act, renderHook } from "@testing-library/react"
import { vi } from "vitest"

export const bindings = {
  ReopenWorkspace: vi.fn(),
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
  ChooseFinderIcon: vi.fn(),
  ResetFinderIcon: vi.fn(),
  OpenFile: vi.fn(),
  ConsumeLaunchPath: vi.fn(),
  QuitApplication: vi.fn(),
}

vi.mock("../../wailsjs/go/main/App", () => bindings)

export const document = { path: "/w/note.md", name: "note.md", content: "on disk", version: "v1" }
export const trashIdentity = "01020304"
export const workspace = { path: "/w", name: "w", entries: [] }

export function resetBindings() {
  localStorage.clear()
  for (const binding of Object.values(bindings)) binding.mockReset()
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
