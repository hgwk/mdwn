// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { bindings, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const path = "/w/note.md"
let disk: { path: string; name: string; content: string; version: string; identity: string }
let now: ReturnType<typeof useWorkspace>
function Window() {
  now = useWorkspace()
  const document = now.documents.find((item) => item.path === path)
  return document ? <SourceMarkdownEditor documentSession={now.sessionIdForPath(path)} content={document.content}
    onChange={(content) => now.updateDocument(path, content)} /> : null
}
const type = () => {
  const view = EditorView.findFromDOM(window.document.querySelector<HTMLElement>(".cm-editor")!)!
  view.dispatch({ changes: { from: 0, insert: "mine " }, userEvent: "input.type" })
}

async function start() {
  disk = { path, name: "note.md", content: "one\n", version: "v1", identity: "id" }
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockImplementation(async () => ({ ...disk }))
  bindings.SaveDocument.mockImplementation(async (_: string, content: string, version: string) => {
    if (version !== disk.version) throw new Error('"note.md" changed on disk since it was opened')
    disk = { ...disk, content, version: `${version}+` }
    return { ...disk }
  })
  render(<Window />)
  await act(async () => { await now.openWorkspace(); await now.openDocument(path) })
}
const anotherProgramWrites = (content: string, version: string) => { disk = { ...disk, content, version } }

it("keeps another program's line when a key lands just as its text is taken in", async () => {
  await start()
  anotherProgramWrites("one\ntheirs\n", "v2")
  // One act: nothing is drawn between the text arriving and the key, unless
  // the arriving text sees to that itself.
  await act(async () => {
    window.dispatchEvent(new Event("focus"))
    await vi.advanceTimersByTimeAsync(0)
    type()
  })
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(disk.content).toBe("mine one\ntheirs\n")
})

it("does the same when the reader has chosen the version on disk", async () => {
  await start()
  anotherProgramWrites("one\ntheirs\n", "v2")
  act(type)
  await act(() => vi.advanceTimersByTimeAsync(1250))
  await act(async () => { await vi.dynamicImportSettled() })
  expect(now.saveIssue?.kind).toBe("conflict")
  await act(async () => { await now.resolveConflict(path, "useDisk"); type() })
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(disk.content).toBe("mine one\ntheirs\n")
})
