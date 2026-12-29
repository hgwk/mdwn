// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const bindings = vi.hoisted(() => ({ TakeCommands: vi.fn(), AnswerCommand: vi.fn(), CommandDocumentClosed: vi.fn() }))
vi.mock("../../wailsjs/go/main/App", () => bindings)
const events = vi.hoisted(() => ({ command: undefined as (() => void) | undefined }))
vi.mock("../../wailsjs/runtime/runtime", () => ({
  EventsOn: (_name: string, listener: () => void) => { events.command = listener; return () => {} },
}))

import { useCliCommands } from "@/hooks/use-cli-commands"
import type { DocumentSession } from "@/types"

const session = (path: string, dirty = false) => ({ path, name: path, content: "", dirty }) as DocumentSession
const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/"))

/** A window that opens a document in its own folder, as MDWN does for one
    outside the folder that is open. */
function mount(folder: string | null, recentFolders: string[] = []) {
  const snapshotRef = { current: folder === null ? null : { path: folder } }
  const documentsRef = { current: [] as DocumentSession[] }
  const goTo = (path: string, documents: DocumentSession[]) => {
    snapshotRef.current = { path }
    documentsRef.current = documents
  }
  const openRecentFolder = vi.fn(async (path: string) => { goTo(path, []) })
  const passThroughFolder = vi.fn()
  const rememberFolder = vi.fn()
  const props = () => ({
    snapshotRef, snapshot: snapshotRef.current, documentsRef, documents: documentsRef.current,
    activePath: documentsRef.current[0]?.path ?? null,
    sessionIdForPath: (path: string) => path, saveStateForPath: () => "Saved",
    openFile: async (path: string) => {
      const here = snapshotRef.current?.path === folderOf(path) ? documentsRef.current : []
      goTo(folderOf(path), [...here, session(path)])
      return { path }
    },
    openRecentFolder, recentFolders, passThroughFolder, rememberFolder,
  })
  const hook = renderHook(() => useCliCommands(props() as never, { comparison: null, compareFiles: vi.fn(), stopComparing: vi.fn() }, vi.fn()))
  const draw = () => act(async () => { hook.rerender() })
  let id = 0
  return {
    openRecentFolder, passThroughFolder, rememberFolder,
    folder: () => snapshotRef.current?.path,
    waitOn: async (path: string) => {
      bindings.TakeCommands.mockResolvedValueOnce([{ id: ++id, command: "open", path, wait: true }])
      await act(async () => { events.command?.() })
      await draw()
    },
    userOpens: async (path: string) => { goTo(path, []); await draw() },
    now: async (documents: DocumentSession[]) => { documentsRef.current = documents; await draw() },
  }
}

describe("the folder after a document waited on is closed", () => {
  beforeEach(() => {
    for (const binding of Object.values(bindings)) binding.mockReset().mockResolvedValue(undefined)
    bindings.TakeCommands.mockResolvedValue([])
    bindings.CommandDocumentClosed.mockResolvedValue(true)
  })
  afterEach(cleanup)

  it("goes back to the one that was open", async () => {
    const window = mount("/home")
    await window.waitOn("/tmp/prompt.md")
    expect(window.folder()).toBe("/tmp")
    await window.now([])
    expect(bindings.CommandDocumentClosed).toHaveBeenCalledWith(1, "/tmp/prompt.md")
    expect(window.openRecentFolder.mock.calls).toEqual([["/home"]])
    // And again the next time.
    await window.waitOn("/tmp/prompt.md")
    await window.now([])
    expect(window.openRecentFolder).toHaveBeenCalledTimes(2)
  })

  it("stays when the document was in the folder already open, or none was", async () => {
    for (const folder of ["/tmp", null]) {
      const window = mount(folder)
      await window.waitOn("/tmp/prompt.md")
      await window.now([])
      expect(window.openRecentFolder).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it("stays where the reader went meanwhile, even back to the same folder", async () => {
    const window = mount("/home")
    await window.waitOn("/tmp/prompt.md")
    await window.userOpens("/elsewhere")
    await window.userOpens("/tmp")
    await window.now([])
    expect(window.openRecentFolder).not.toHaveBeenCalled()
  })

  it("has the next launch open the reader's own folder, whichever it passed through", async () => {
    const window = mount("/home", ["/var"])
    await window.waitOn("/tmp/prompt.md")
    // Only the folder that was not among the recent ones is taken out of them.
    expect(window.passThroughFolder.mock.calls).toEqual([["/home", "/tmp"]])
    await window.waitOn("/tmp/second.md")
    await window.waitOn("/var/c.md")
    expect(window.passThroughFolder.mock.calls).toEqual([["/home", "/tmp"], ["/home", undefined]])
    await window.now([])
    expect(window.folder()).toBe("/home")
    expect(window.rememberFolder).not.toHaveBeenCalled()
  })

  it("goes back when the command was ended and nothing is left open there", async () => {
    const window = mount("/home")
    await window.waitOn("/tmp/prompt.md")
    bindings.CommandDocumentClosed.mockResolvedValue(false)
    await window.now([])
    expect(window.folder()).toBe("/home")
  })

  it("stays when the command was ended and the reader has another document there", async () => {
    const window = mount("/home")
    await window.waitOn("/tmp/prompt.md")
    bindings.CommandDocumentClosed.mockResolvedValue(false)
    await window.now([session("/tmp/other.md")])
    expect(window.openRecentFolder).not.toHaveBeenCalled()
    expect(window.rememberFolder.mock.calls).toEqual([["/tmp"]])
    // Where the next one goes back to is where the reader is now.
    bindings.CommandDocumentClosed.mockResolvedValue(true)
    await window.waitOn("/var/c.md")
    await window.now([])
    expect(window.openRecentFolder.mock.calls).toEqual([["/tmp"]])
  })

  it("stays while another document there holds an unsaved edit", async () => {
    const window = mount("/home")
    await window.waitOn("/tmp/prompt.md")
    await window.now([session("/tmp/other.md", true)])
    expect(bindings.CommandDocumentClosed).toHaveBeenCalledWith(1, "/tmp/prompt.md")
    expect(window.openRecentFolder).not.toHaveBeenCalled()
  })

  it("goes back to the first folder, once nothing is waited on", async () => {
    const window = mount("/home")
    await window.waitOn("/tmp/a.md")
    await window.waitOn("/tmp/b.md")
    await window.now([session("/tmp/b.md")])
    expect(window.openRecentFolder).not.toHaveBeenCalled()
    // A document in a third folder ends the wait on b by replacing its folder.
    await window.waitOn("/var/c.md")
    expect(window.openRecentFolder).not.toHaveBeenCalled()
    await window.now([])
    expect(window.openRecentFolder.mock.calls).toEqual([["/home"]])
  })
})
