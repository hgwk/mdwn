// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ TakeCommands: vi.fn(), AnswerCommand: vi.fn(), CommandDocumentClosed: vi.fn() }))
vi.mock("../../wailsjs/go/main/App", () => bindings)
const events = vi.hoisted(() => ({ command: undefined as (() => void) | undefined }))
vi.mock("../../wailsjs/runtime/runtime", () => ({
  EventsOn: (name: string, listener: () => void) => {
    if (name === "mdwn:cli-request") events.command = listener
    return () => {}
  },
}))

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import type { ComparedPair } from "@/editor/create-comparison"
import { useCliCommands } from "@/hooks/use-cli-commands"
import { REVEAL_LINE_EVENT } from "@/lib/reveal-line"
import type { DocumentSession } from "@/types"

const note = { path: "/w/note.md", name: "note.md", content: "one\ntwo\nthree", dirty: false } as DocumentSession
const other = { ...note, path: "/w/other.md", name: "other.md" } as DocumentSession

function mount(open: DocumentSession[] = [note], active: string | null = note.path) {
  const documentsRef = { current: open }
  const snapshotRef = { current: { path: "/w" } }
  const sessions = new Map([[note.path, 1], [other.path, 2]])
  const props = {
    snapshotRef, snapshot: { ...snapshotRef.current }, documentsRef, documents: open, activePath: active,
    sessionIdForPath: (path: string) => sessions.get(path),
    saveStateForPath: vi.fn(() => "Saved"),
    saveProblemForPath: vi.fn((_: string): string | undefined => undefined),
    openFile: vi.fn(async (path: string): Promise<{ path?: string; failure?: string }> => ({ path })),
    beginOpening: vi.fn(() => ({ arrived: vi.fn(), ended: vi.fn(), refused: vi.fn(), readerPaused: vi.fn(async (_: number) => {}) })),
    openRecentFolder: vi.fn(async (path: string) => { snapshotRef.current = { path } }), recentFolders: [], passThroughFolder: vi.fn(), rememberFolder: vi.fn(),
  }
  const comparison = { comparison: null as ComparedPair | null, compareFiles: vi.fn(), stopComparing: vi.fn() }
  const keepNote = vi.fn()
  const hook = renderHook((now: typeof props) => useCliCommands(now as never, comparison, keepNote), { initialProps: props })
  const show = (documents: DocumentSession[], activePath: string | null) => {
    documentsRef.current = documents
    hook.rerender({ ...props, documents, activePath, snapshot: { ...snapshotRef.current } })
  }
  return { props, sessions, show, comparison, keepNote }
}

/** What the backend does for each request: tells the window, which takes it. */
async function ask(...asked: Record<string, unknown>[]) {
  bindings.TakeCommands.mockResolvedValueOnce(asked)
  await act(async () => { events.command?.() })
}
const answerTo = (id: number) => bindings.AnswerCommand.mock.calls.find(([each]) => each === id)?.[1]

function editorHolding(text: string, anchor = 0, head = anchor) {
  const panel = window.document.body.appendChild(window.document.createElement("div"))
  panel.id = DOCUMENT_PANEL_ID
  return new EditorView({ doc: text, selection: { anchor, head }, parent: panel })
}

describe("answering the mdwn command", () => {
  beforeEach(() => {
    for (const binding of Object.values(bindings)) binding.mockReset().mockResolvedValue(undefined)
    bindings.TakeCommands.mockResolvedValue([])
  })
  afterEach(() => {
    cleanup()
    window.document.body.replaceChildren()
  })

  it("takes what was asked before the window was there", async () => {
    bindings.TakeCommands.mockResolvedValueOnce([{ id: 1, command: "current" }])
    await act(async () => { mount() })
    expect(answerTo(1).state.document).toBe(note.path)
  })

  it("says what is in front, without the text of any document", async () => {
    editorHolding("one\ntwo\nthree", 4, 8)
    const { props } = mount([note, other])
    props.saveStateForPath.mockImplementation(((path: string) => path === note.path ? "Edited" : "Not on disk") as never)

    await ask({ id: 1, command: "current" })

    // Line two taken whole ends at the start of line three.
    expect(answerTo(1).state).toEqual({
      running: true, workspace: "/w", document: note.path, line: 3, selectionStart: 2, selectionEnd: 2,
      tabs: [{ path: note.path, active: true, save: "edited" }, { path: other.path, active: false, save: "missing" }],
    })
    expect(JSON.stringify(answerTo(1))).not.toContain("two")
  })

  it("says why a save is stopped, in a word of its own", async () => {
    const { props } = mount([note, other])
    // The second after the reader put the message away: it is stopped all the same.
    props.saveStateForPath.mockImplementation(((path: string) => path === note.path ? "Save failed" : "Edited") as never)
    props.saveProblemForPath.mockImplementation((path) => path === note.path ? "conflict" : "generic")
    await ask({ id: 1, command: "current" })
    expect(answerTo(1).state.tabs).toEqual([
      { path: note.path, active: true, save: "failed", problem: "changed-on-disk" },
      { path: other.path, active: false, save: "failed", problem: "other" },
    ])
  })

  it("gives the selected text, and says when it is not on disk yet", async () => {
    editorHolding("one\ntwo\nthree", 0, 7)
    mount([{ ...note, dirty: true }])
    await ask({ id: 1, command: "selection" })
    expect(answerTo(1).selection).toEqual({ path: note.path, startLine: 1, endLine: 2, text: "one\ntwo", unsaved: true })
  })

  it("gives nothing when nothing is selected", async () => {
    editorHolding("one", 1)
    mount()
    await ask({ id: 1, command: "selection" })
    expect(answerTo(1).selection).toBeUndefined()
  })

  it("does not move the caret from under words being typed", async () => {
    vi.useFakeTimers({ now: 0 })
    const lines: unknown[] = []
    const heard = (event: Event) => lines.push((event as CustomEvent).detail)
    window.addEventListener(REVEAL_LINE_EVENT, heard)
    mount()
    const view = editorHolding(note.content)
    view.dom.parentElement!.setAttribute("role", "tabpanel")
    view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }))
    await ask({ id: 1, command: "open", path: note.path, line: 2 })
    expect(lines).toEqual([])
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(lines).toEqual([{ line: 2 }])
    window.removeEventListener(REVEAL_LINE_EVENT, heard)
    vi.useRealTimers()
  })

  it("goes to the line once the document is in front", async () => {
    const lines: unknown[] = []
    const heard = (event: Event) => lines.push((event as CustomEvent).detail)
    window.addEventListener(REVEAL_LINE_EVENT, heard)
    editorHolding("one\ntwo\nthree")
    const { show } = mount()
    await ask({ id: 1, command: "open", path: other.path, line: 2 })
    expect(answerTo(1)).toEqual({ path: other.path, line: 2 })
    expect(lines).toEqual([])

    act(() => show([note, other], other.path))
    expect(lines).toEqual([{ line: 2 }])

    // Again for the one already in front, and past its end.
    await ask({ id: 2, command: "open", path: other.path, line: 99 })
    expect(lines).toEqual([{ line: 2 }, { line: 3 }])
    expect(answerTo(2)).toEqual({ path: other.path, line: 3 })
    window.removeEventListener(REVEAL_LINE_EVENT, heard)
  })

  it("tells the command when the tab it waits on closes, and not when it is renamed", async () => {
    const { sessions, show } = mount([note, other])
    await ask({ id: 5, command: "open", path: note.path, wait: true })

    sessions.set("/w/renamed.md", 1)
    act(() => show([{ ...note, path: "/w/renamed.md" }, other], other.path))
    expect(bindings.CommandDocumentClosed).not.toHaveBeenCalled()

    act(() => show([other], other.path))
    expect(bindings.CommandDocumentClosed.mock.calls).toEqual([[5, "/w/renamed.md"]])
  })

  it("passes on why a document did not open", async () => {
    const { props } = mount()
    props.openFile.mockResolvedValue({ failure: "it was cancelled" })
    await ask({ id: 1, command: "open", path: other.path, wait: true })
    expect(answerTo(1)).toEqual({ failure: "it was cancelled" })
    expect(bindings.CommandDocumentClosed).not.toHaveBeenCalled()
  })

  it("opens a folder, and leaves the one already open as it is", async () => {
    const { props } = mount()
    await ask({ id: 1, command: "open", path: "/w", isDir: true })
    expect(props.openRecentFolder).not.toHaveBeenCalled()
    await ask({ id: 2, command: "open", path: "/x", isDir: true })
    expect(answerTo(2)).toEqual({ path: "/x" })
    props.openRecentFolder.mockResolvedValue(undefined)
    await ask({ id: 3, command: "open", path: "/y", isDir: true })
    expect(answerTo(3).failure).toMatch(/not opened/)
  })

  it("does not take the folder from under a reader who is writing, and says why", async () => {
    const { props } = mount()
    const opening = { arrived: vi.fn(), ended: vi.fn(), refused: vi.fn(), readerPaused: vi.fn(async (_: number) => { throw new Error("someone is writing") }) }
    props.beginOpening.mockReturnValue(opening)
    await ask({ id: 1, command: "open", path: "/x", isDir: true })
    expect(answerTo(1)).toEqual({ failure: "someone is writing" })
    expect(props.openRecentFolder).not.toHaveBeenCalled()
  })

  it("shows two files side by side, and an open puts them away", async () => {
    const { comparison } = mount()
    const texts = [{ path: "/w/note.md", content: "a" }, { path: "/x/b.md", content: "b" }]
    await ask({ id: 1, command: "diff", texts })
    expect(comparison.compareFiles.mock.calls).toEqual([texts])
    expect(answerTo(1)).toEqual({})
    await ask({ id: 2, command: "open", path: note.path })
    expect(comparison.stopComparing).toHaveBeenCalledTimes(1)
  })

  it("says which file of a comparison is selected in, and not the document behind it", async () => {
    const panel = window.document.body.appendChild(window.document.createElement("div"))
    panel.id = DOCUMENT_PANEL_ID
    panel.className = "mdwn-comparison"
    const [left, right] = ["one\ntwo", "another\nfile"].map((doc) => new EditorView({ doc, parent: panel }))
    const { comparison } = mount([{ ...note, dirty: true }])
    comparison.comparison = {
      left: { label: "l", content: "", path: note.path, otherVersion: true }, right: { label: "r", content: "", path: "/x/b.md" },
    }
    await ask({ id: 1, command: "selection" }, { id: 2, command: "current" })
    expect(answerTo(1).selection).toBeUndefined()
    expect(answerTo(2).state).toMatchObject({ document: note.path, comparing: [note.path, "/x/b.md"], line: 0, selectionStart: 0 })

    right.dispatch({ selection: { anchor: 8, head: 12 } })
    await ask({ id: 3, command: "selection" })
    expect(answerTo(3).selection).toEqual({ path: "/x/b.md", startLine: 2, endLine: 2, text: "file", unsaved: false })

    right.dispatch({ selection: { anchor: 0 } })
    left.dispatch({ selection: { anchor: 0, head: 3 } })
    await ask({ id: 4, command: "selection" })
    expect(answerTo(4).selection).toEqual({ path: note.path, startLine: 1, endLine: 1, text: "one", unsaved: true, otherVersion: true })
  })

  it("keeps what is said beside a document once it has opened", async () => {
    const { props, keepNote } = mount([note, other])
    await ask({ id: 1, command: "open", path: other.path, note: "only part 3", from: "Claude" })
    await ask({ id: 2, command: "open", path: note.path })
    props.openFile.mockResolvedValue({ failure: "it was cancelled" })
    await ask({ id: 3, command: "open", path: note.path, note: "never seen" })
    expect(keepNote.mock.calls).toEqual([[2, { text: "only part 3", from: "Claude" }]])
  })

  it("says what is in front while an open waits on the reader", async () => {
    const { props } = mount()
    props.openFile.mockReturnValue(new Promise(() => {}))
    await ask({ id: 1, command: "open", path: other.path }, { id: 2, command: "current" })
    expect(answerTo(1)).toBeUndefined()
    expect(answerTo(2).state.running).toBe(true)
  })
})
