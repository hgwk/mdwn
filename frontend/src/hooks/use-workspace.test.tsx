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
  QuitApplication: vi.fn(),
}
vi.mock("../../wailsjs/go/main/App", () => bindings)
const { useWorkspace } = await import("@/hooks/use-workspace")
const document = { path: "/w/note.md", name: "note.md", content: "on disk", version: "v1" }
const workspace = { path: "/w", name: "w", entries: [] }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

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


describe("a document deleted while it was open", () => {
  beforeEach(() => {
    localStorage.clear()
    for (const binding of Object.values(bindings)) binding.mockReset()
  })

  it("offers to write the buffer back, because it is the only copy left", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error("document is no longer on disk"))
    const view = await openDocument()

    await act(async () => {
      await view.result.current.saveDocument(document.path)
    })
    await waitFor(() => expect(view.result.current.missingPath).toBe(document.path))

    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v9" })
    await act(async () => {
      await view.result.current.restoreDocument()
    })

    expect(bindings.SaveDocument).toHaveBeenLastCalledWith(document.path, "edited in memory", "")
    expect(view.result.current.missingPath).toBeNull()
    expect(view.result.current.documents[0]?.dirty).toBe(false)
  })
})

describe("closing a document while an edit is still settling", () => {
  beforeEach(() => {
    localStorage.clear()
    for (const binding of Object.values(bindings)) binding.mockReset()
  })

  it("closes it instead of doing nothing at all", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...document })
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openDocument(document.path)
    })
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "landed late", version: "v2" })

    // The editor flushes its change into React state in the same tick as the
    // close button click, so the document turns dirty after the save that
    // closeDocument awaited has already reported a clean buffer.
    await act(async () => {
      const closing = view.result.current.closeDocument(document.path)
      view.result.current.updateDocument(document.path, "landed late")
      await closing
    })

    expect(view.result.current.documents).toHaveLength(0)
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

describe("dirty document lifecycle", () => {
  beforeEach(() => {
    localStorage.clear()
    for (const binding of Object.values(bindings)) binding.mockReset()
  })

  it("saves an edit made while close is waiting before removing the tab", async () => {
    const first = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ ...document, content: "latest", version: "v3" })
    const view = await openDocument()
    let closing!: Promise<void>
    act(() => { closing = view.result.current.closeDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(1))

    act(() => view.result.current.updateDocument(document.path, "latest"))
    await act(async () => {
      first.resolve({ ...document, content: "edited in memory", version: "v2" })
      await closing
    })

    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(2, document.path, "latest", "v2")
    expect(view.result.current.documents).toEqual([])
  })

  it("keeps a newer edit dirty when keep-mine finishes", async () => {
    bindings.SaveDocument.mockRejectedValueOnce(new Error("document changed on disk"))
    const view = await openDocument()
    bindings.ReadDocument.mockResolvedValue({ ...document, content: "outside", version: "v2" })
    await act(async () => { await view.result.current.saveDocument(document.path) })
    await waitFor(() => expect(view.result.current.conflict).not.toBeNull())

    const keeping = deferred<typeof document>()
    bindings.SaveDocument.mockReturnValueOnce(keeping.promise)
    let resolving!: Promise<void>
    act(() => { resolving = view.result.current.resolveConflict("keepMine") })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(2))
    act(() => view.result.current.updateDocument(document.path, "newer edit"))
    await act(async () => {
      keeping.resolve({ ...document, content: "edited in memory", version: "v3" })
      await resolving
    })

    expect(view.result.current.documents[0]).toMatchObject({ content: "newer edit", version: "v3", dirty: true })
    expect(view.result.current.saveState).toBe("Edited")
  })

  it("does not let one successful concurrent save hide another failure", async () => {
    const second = { path: "/w/two.md", name: "two.md", content: "two", version: "v1" }
    bindings.ReadDocument.mockImplementation(async (path: string) => path === second.path ? second : document)
    const view = renderHook(() => useWorkspace())
    await act(async () => {
      await view.result.current.openDocument(document.path)
      await view.result.current.openDocument(second.path)
    })
    act(() => {
      view.result.current.updateDocument(document.path, "one edited")
      view.result.current.updateDocument(second.path, "two edited")
    })
    bindings.SaveDocument.mockImplementation(async (path: string) => {
      if (path === document.path) throw new Error("first failed")
      return { ...second, content: "two edited", version: "v2" }
    })

    await act(async () => {
      expect(await view.result.current.saveDocuments([document.path, second.path])).toBe(false)
    })

    expect(view.result.current.saveState).toBe("Save failed")
    expect(view.result.current.error).toContain("first failed")
    expect(view.result.current.documents.find((item) => item.path === second.path)?.dirty).toBe(false)
  })

  it("saves the latest buffer before duplicating the file", async () => {
    const first = deferred<typeof document>()
    const copy = { ...document, path: "/w/note copy.md", name: "note copy.md", version: "copy-v1" }
    bindings.SaveDocument.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ ...document, content: "latest", version: "v3" })
    bindings.DuplicateDocument.mockResolvedValue(copy)
    const view = await openDocument()
    let duplicating!: Promise<void>
    act(() => { duplicating = view.result.current.duplicateDocument(document.path) })
    await waitFor(() => expect(bindings.SaveDocument).toHaveBeenCalledTimes(1))
    expect(bindings.DuplicateDocument).not.toHaveBeenCalled()

    act(() => view.result.current.updateDocument(document.path, "latest"))
    await act(async () => {
      first.resolve({ ...document, content: "edited in memory", version: "v2" })
      await duplicating
    })

    expect(bindings.SaveDocument).toHaveBeenNthCalledWith(2, document.path, "latest", "v2")
    expect(bindings.DuplicateDocument).toHaveBeenCalledWith(document.path)
  })

  it("does not replace dirty buffers when an OS-opened file is cancelled", async () => {
    bindings.OpenWorkspace.mockResolvedValue(workspace)
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    bindings.ReadDocument.mockResolvedValue(document)
    await act(async () => {
      await view.result.current.openDocument(document.path)
      view.result.current.updateDocument(document.path, "keep this")
    })
    bindings.OpenFile.mockResolvedValue({
      workspace: { path: "/other", name: "other", entries: [] },
      document: { path: "/other/opened.md", name: "opened.md", content: "opened", version: "x1" },
    })
    act(() => { void view.result.current.openFile("/other/opened.md") })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })

    expect(view.result.current.snapshot?.path).toBe("/w")
    expect(view.result.current.documents[0]).toMatchObject({ content: "keep this", dirty: true })
  })

  it("saves an affected buffer before moving its folder to Trash", async () => {
    bindings.SaveDocument.mockResolvedValue({ ...document, content: "edited in memory", version: "v2" })
    bindings.TrashEntry.mockResolvedValue({ path: "/w", workspace: { ...workspace, entries: [] } })
    const view = await openDocument()
    let trashing!: Promise<unknown>
    act(() => { trashing = view.result.current.trashEntry("/w") })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => {
      await view.result.current.resolveUnsavedAction("save")
      await trashing
    })

    expect(bindings.SaveDocument).toHaveBeenCalledWith(document.path, "edited in memory", "v1")
    expect(bindings.TrashEntry).toHaveBeenCalledWith("/w")
    expect(view.result.current.documents).toEqual([])
  })

  it("does not quit until dirty buffers are explicitly handled", async () => {
    bindings.QuitApplication.mockResolvedValue(undefined)
    const view = await openDocument()
    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await act(async () => { await view.result.current.resolveUnsavedAction("cancel") })
    expect(bindings.QuitApplication).not.toHaveBeenCalled()

    act(() => { void view.result.current.quitApplication() })
    await waitFor(() => expect(view.result.current.unsavedAction).not.toBeNull())
    await act(async () => { await view.result.current.resolveUnsavedAction("discard") })
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
  })
})
