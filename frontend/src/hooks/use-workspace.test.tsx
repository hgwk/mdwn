// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const bindings = {
  ReopenWorkspace: vi.fn(),
  OpenWorkspace: vi.fn(),
  ReadDocument: vi.fn(),
  SaveDocument: vi.fn(),
  CreateDocument: vi.fn(),
  DuplicateDocument: vi.fn(),
  RenameEntry: vi.fn(),
  CreateFolder: vi.fn(),
  MoveEntry: vi.fn(),
  TrashEntry: vi.fn(),
  SetFinderLabel: vi.fn(),
  ChooseFinderIcon: vi.fn(),
  ResetFinderIcon: vi.fn(),
  OpenFile: vi.fn(),
  ConsumeLaunchPath: vi.fn(),
}
vi.mock("../../wailsjs/go/main/App", () => bindings)

const { useWorkspace } = await import("@/hooks/use-workspace")

const document = { path: "/w/note.md", name: "note.md", content: "on disk", version: "v1" }

async function openDocument() {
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

describe("a document that changed on disk", () => {
  beforeEach(() => {
    localStorage.clear()
    for (const binding of Object.values(bindings)) binding.mockReset()
  })

  it("offers the version on disk instead of a bare failure", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error("document changed on disk"))
    const view = await openDocument()
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed elsewhere", version: "v2" })

    await act(async () => {
      await view.result.current.saveDocument(document.path)
    })

    await waitFor(() =>
      expect(view.result.current.conflict).toEqual({
        path: document.path,
        diskContent: "changed elsewhere",
        diskVersion: "v2",
      }),
    )
  })

  it("keeps my version by saving over the file when I choose to", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error("document changed on disk"))
    const view = await openDocument()
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed elsewhere", version: "v2" })
    await act(async () => {
      await view.result.current.saveDocument(document.path)
    })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v3" })
    await act(async () => {
      await view.result.current.resolveConflict("keepMine")
    })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(document.path, "edited in memory", "v2")
    expect(view.result.current.conflict).toBeNull()
    expect(view.result.current.documents[0]?.dirty).toBe(false)
  })

  it("takes the version on disk and drops my edit when I choose to", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error("document changed on disk"))
    const view = await openDocument()
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "changed elsewhere", version: "v2" })
    await act(async () => {
      await view.result.current.saveDocument(document.path)
    })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    await act(async () => {
      await view.result.current.resolveConflict("useDisk")
    })

    expect(view.result.current.documents[0]?.content).toBe("changed elsewhere")
    expect(view.result.current.documents[0]?.dirty).toBe(false)
    expect(view.result.current.conflict).toBeNull()
  })
})


describe("closing a document whose save fails", () => {
  beforeEach(() => {
    localStorage.clear()
    for (const binding of Object.values(bindings)) binding.mockReset()
  })

  it("keeps the document open so the edit is not discarded", async () => {
    bindings.SaveDocument.mockRejectedValue(new Error("permission denied"))
    const view = await openDocument()

    await act(async () => {
      await view.result.current.closeDocument(document.path)
    })

    await waitFor(() => expect(view.result.current.saveState).toBe("Save failed"))
    expect(view.result.current.documents.map((entry) => entry.path)).toContain(document.path)
    expect(view.result.current.documents[0]?.content).toBe("edited in memory")
  })
})
