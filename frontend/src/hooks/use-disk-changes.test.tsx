// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ DiskWatchActive: vi.fn(), ReadDocument: vi.fn(), RefreshWorkspace: vi.fn() }))
vi.mock("../../wailsjs/go/main/App", () => bindings)
const events = vi.hoisted(() => ({ listeners: new Map<string, () => void>() }))
vi.mock("../../wailsjs/runtime/runtime", () => ({
  EventsOn: (name: string, listener: () => void) => {
    events.listeners.set(name, listener)
    return () => events.listeners.delete(name)
  },
}))

import { DOCUMENT_CHECK_MS, LISTING_CHECK_MS, WATCHED_CHECK_MS, useDiskChanges } from "@/hooks/use-disk-changes"
import type { DocumentSession, WorkspaceSnapshot } from "@/types"

const note = { path: "/w/note.md", name: "note.md", content: "old", version: "v1", readOnly: false, dirty: false } as DocumentSession
const tree = { name: "w", path: "/w", tree: [] } as unknown as WorkspaceSnapshot

function mount(start: DocumentSession[], options: { saving?: boolean, issue?: boolean } = {}) {
  const documentsRef = { current: start }
  const snapshotRef = { current: tree as WorkspaceSnapshot | null }
  const setSnapshot = vi.fn((next: WorkspaceSnapshot) => { snapshotRef.current = next })
  const sessions = {
    documentsRef,
    replaceDocuments: (change: (current: DocumentSession[]) => DocumentSession[]) => (documentsRef.current = change(documentsRef.current)),
    hasSaveIssue: () => options.issue ?? false,
    saveStateForPath: () => options.saving ? "Saving…" : "Saved",
  }
  const hook = renderHook(() => useDiskChanges(sessions, {
    snapshotRef, setSnapshot, runWorkspaceOperation: (operation) => operation(), onIdentityChange: vi.fn(),
  }))
  return { documentsRef, setSnapshot, unmount: hook.unmount }
}

/** What the backend's watch emits when something in the folder changed. */
async function diskChanged() {
  await act(async () => { events.listeners.get("mdwn:disk-changed")?.() })
}

async function wait(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe("keeping the screen in step with the disk", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    bindings.ReadDocument.mockReset()
    bindings.RefreshWorkspace.mockReset().mockResolvedValue(tree)
    bindings.DiskWatchActive.mockReset().mockResolvedValue(false)
  })
  afterEach(() => vi.useRealTimers())

  it("shows a document's new text when another program changed its file", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...note, content: "new", version: "v2" })
    const { documentsRef } = mount([note])

    await wait(DOCUMENT_CHECK_MS)

    expect(documentsRef.current[0]).toMatchObject({ content: "new", version: "v2", dirty: false })
  })

  it("leaves a document alone while it holds an unsaved edit", async () => {
    bindings.ReadDocument.mockResolvedValue({ ...note, content: "new", version: "v2" })
    const { documentsRef } = mount([{ ...note, content: "mine", dirty: true }])

    await wait(DOCUMENT_CHECK_MS)

    expect(documentsRef.current[0].content).toBe("mine")
    expect(bindings.ReadDocument).not.toHaveBeenCalled()
  })

  it.each([["saving", { saving: true }], ["showing a save problem", { issue: true }]])(
    "leaves a document alone while it is %s", async (_case, options) => {
      bindings.ReadDocument.mockResolvedValue({ ...note, content: "new", version: "v2" })
      const { documentsRef } = mount([note], options)

      await wait(DOCUMENT_CHECK_MS)

      expect(documentsRef.current[0].content).toBe("old")
    },
  )

  /** Typed into while its file was being read: the reader's text wins. */
  it("keeps what was typed while the file was being read", async () => {
    let finish!: (value: unknown) => void
    bindings.ReadDocument.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    const { documentsRef } = mount([note])
    await wait(DOCUMENT_CHECK_MS)

    documentsRef.current = [{ ...note, content: "typed", dirty: true }]
    await act(async () => { finish({ ...note, content: "new", version: "v2" }) })

    expect(documentsRef.current[0].content).toBe("typed")
  })

  it("shows a file added to the folder", async () => {
    const grown = { ...tree, tree: [{ name: "new.md", path: "/w/new.md" }] } as unknown as WorkspaceSnapshot
    bindings.RefreshWorkspace.mockResolvedValue(grown)
    const { setSnapshot } = mount([])

    await wait(LISTING_CHECK_MS)

    expect(setSnapshot).toHaveBeenCalledWith(grown)
  })

  it("does not redraw the tree when nothing in the folder changed", async () => {
    const { setSnapshot } = mount([])

    await wait(LISTING_CHECK_MS)

    expect(bindings.RefreshWorkspace).toHaveBeenCalled()
    expect(setSnapshot).not.toHaveBeenCalled()
  })

  describe("while the backend watches the folder", () => {
    beforeEach(() => bindings.DiskWatchActive.mockResolvedValue(true))

    it("does not read the open documents on the short timer", async () => {
      bindings.ReadDocument.mockResolvedValue(note)
      mount([note])

      await wait(DOCUMENT_CHECK_MS * 4)

      expect(bindings.ReadDocument).not.toHaveBeenCalled()
      expect(bindings.RefreshWorkspace).not.toHaveBeenCalled()
    })

    it("compares with the disk as soon as the watch tells a change", async () => {
      bindings.ReadDocument.mockResolvedValue({ ...note, content: "new", version: "v2" })
      const grown = { ...tree, tree: [{ name: "new.md", path: "/w/new.md" }] } as unknown as WorkspaceSnapshot
      bindings.RefreshWorkspace.mockResolvedValue(grown)
      const { documentsRef, setSnapshot } = mount([note])

      await diskChanged()

      expect(documentsRef.current[0]).toMatchObject({ content: "new", version: "v2" })
      expect(setSnapshot).toHaveBeenCalledWith(grown)
    })

    /** A watch can miss a change - another computer writing to a network
        volume tells this one nothing - so the disk is still compared, rarely. */
    it("still compares now and then, for a change the watch missed", async () => {
      bindings.ReadDocument.mockResolvedValue({ ...note, content: "new", version: "v2" })
      const { documentsRef } = mount([note])

      await wait(WATCHED_CHECK_MS + DOCUMENT_CHECK_MS)

      expect(documentsRef.current[0].content).toBe("new")
    })

    /** The first read may have happened before the second change landed. */
    it("compares again when a change is told while it is already comparing", async () => {
      let finish!: (value: unknown) => void
      bindings.ReadDocument
        .mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
        .mockResolvedValue({ ...note, content: "newest", version: "v3" })
      const { documentsRef } = mount([note])
      await diskChanged()

      await diskChanged()
      await act(async () => { finish({ ...note, content: "new", version: "v2" }) })
      await wait(0)

      expect(bindings.ReadDocument).toHaveBeenCalledTimes(2)
      expect(documentsRef.current[0].content).toBe("newest")
    })

    it("stops listening when it is unmounted", async () => {
      const { unmount } = mount([note])

      unmount()

      expect(events.listeners.has("mdwn:disk-changed")).toBe(false)
    })
  })
})
