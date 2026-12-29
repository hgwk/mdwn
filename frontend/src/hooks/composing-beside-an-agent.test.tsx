// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ DiskWatchActive: vi.fn(async () => true), ReadDocument: vi.fn(), RefreshWorkspace: vi.fn(() => new Promise(() => {})) }))
vi.mock("../../wailsjs/go/main/App", () => bindings)
const events = vi.hoisted(() => ({ told: () => {} }))
vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: (_name: string, listener: () => void) => { events.told = listener; return () => {} } }))

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { loadOutsideMarking } from "@/editor/outside-text"
import { useDiskChanges } from "@/hooks/use-disk-changes"
import type { DocumentSession } from "@/types"

const text = "첫 문단.\n\n둘째 문단.한\n\n끝."
const note = { path: "/w/note.md", name: "note.md", content: text, version: "v1", readOnly: false, dirty: false } as DocumentSession

/** A document in front, with a syllable being put together in it. */
function composing() {
  const panel = document.body.appendChild(document.createElement("div"))
  panel.id = DOCUMENT_PANEL_ID
  const view = new EditorView({ doc: text, selection: { anchor: text.indexOf("한") + 1 }, parent: panel })
  let going = true
  Object.defineProperty(view, "composing", { get: () => going })
  const documentsRef = { current: [note] }
  renderHook(() => useDiskChanges({
    documentsRef, replaceText: (change) => { documentsRef.current = change(documentsRef.current) },
    hasSaveIssue: () => false, saveStateForPath: () => "Saved", isGone: () => false, forgetSettled: () => {},
    fromDisk: (now: DocumentSession, disk: object) => (disk as DocumentSession).version === now.version ? now : { ...now, ...disk, dirty: false }, clearAbsence: () => {},
    settleWithListing: async () => {}, settleWithoutListing: async () => {},
  }, {
    snapshotRef: { current: null }, setSnapshot: () => {}, runWorkspaceOperation: (operation) => operation(),
    onIdentityChange: () => {}, onDocumentMoved: () => {},
  }))
  return {
    now: () => documentsRef.current[0].content,
    disk: async (content: string) => {
      bindings.ReadDocument.mockResolvedValue({ ...note, content, version: "v2" })
      await act(async () => { events.told(); await vi.advanceTimersByTimeAsync(10) })
    },
    end: async () => {
      going = false
      await act(async () => {
        view.contentDOM.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }))
        await vi.advanceTimersByTimeAsync(200)
      })
    },
  }
}

describe("a file changed while the reader is composing a syllable in it", () => {
  beforeAll(loadOutsideMarking)
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { cleanup(); vi.useRealTimers(); document.body.replaceChildren() })

  it("waits for the syllable when its own line changed", async () => {
    const { now, disk, end } = composing()
    const theirs = text.replace("둘째", "두 번째")
    await disk(theirs)
    expect(now()).toBe(text)
    await end()
    expect(now()).toBe(theirs)
  })

  it("shows a change anywhere else at once", async () => {
    const { now, disk } = composing()
    const theirs = text.replace("첫 문단.", "첫 문단.\n\n새 문단.")
    await disk(theirs)
    expect(now()).toBe(theirs)
  })
})
