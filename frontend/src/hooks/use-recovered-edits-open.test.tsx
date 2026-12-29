// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { outsideChanges } from "@/editor/outside-changes"
import { loadOutsideMarking } from "@/editor/outside-text"
import { bindings, document, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")
const { useRecoveryCopies } = await import("./use-recovery-copies")
const { useRecoveredEdits } = await import("./use-recovered-edits")

let app: ReturnType<typeof useWorkspace> & { recovered: ReturnType<typeof useRecoveredEdits> }
/** The hooks with the editor they feed, given to each document as the pane does. */
function Window() {
  const open = useWorkspace()
  app = { ...open, recovered: useRecoveredEdits(open, useRecoveryCopies(open)) }
  const shown = open.documents.find((item) => item.path === open.activePath)
  const session = shown && open.sessionIdForPath(shown.path)
  return shown ? <SourceMarkdownEditor key={session} documentSession={session} content={shown.content}
    onChange={(content) => open.updateDocument(shown.path, content)} /> : null
}
const other = { ...document, path: "/w/b.md", name: "b.md", content: "b", identity: "b-id" }

beforeAll(loadOutsideMarking)
afterEach(cleanup)
beforeEach(() => {
  resetBindings()
  bindings.ReopenWorkspace.mockResolvedValue(workspace)
  bindings.ReadDocument.mockImplementation(async (path: string) => path === other.path ? other : { ...document, content: "one\ntwo" })
  bindings.SaveDocument.mockReturnValue(new Promise(() => {}))
  bindings.KeepRecoveryCopy.mockReset().mockImplementation(async (id: string) => id || "new")
  bindings.RemoveRecoveryCopy.mockReset().mockResolvedValue(undefined)
  bindings.RecoveryOriginal.mockReset().mockResolvedValue({ content: "one\ntwo", readable: true, missing: false })
  bindings.RecoveryCopies.mockReset().mockResolvedValue({ damaged: 0, unreadable: 0, folder: "/support", copies: [{
    id: "left", savedAt: 1, path: document.path, workspace: "/w", content: "one\nmine", version: "v1", identity: document.identity,
  }] })
})

async function start() {
  const { container } = render(<Window />)
  await waitFor(() => expect(app.recovered.offer).not.toBeNull())
  await act(async () => { await app.openRecentFolder("/w") })
  await act(async () => { await app.openDocument(document.path) })
  await act(async () => { await app.openDocument(other.path) })
  return () => EditorView.findFromDOM(container.querySelector<HTMLElement>(".cm-editor")!)!.state
}

it.each([true, false])("does not mark the reader's own text as changed outside (in front: %s)", async (inFront) => {
  const editor = await start()
  if (inFront) act(() => app.activateDocument(document.path))
  await act(async () => { await app.recovered.restore() })
  expect(editor().doc.toString()).toBe("one\nmine")
  expect(outsideChanges(editor())).toEqual([])
  expect(app.documents.map(({ path, dirty }) => [path, dirty])).toEqual([[document.path, true], [other.path, false]])
})

it("leaves the caret where it was", async () => {
  const editor = await start()
  act(() => app.activateDocument(document.path))
  act(() => {
    EditorView.findFromDOM(window.document.querySelector<HTMLElement>(".cm-editor")!)!.dispatch({ selection: { anchor: 6 } })
  })
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 450)) })
  await act(async () => { await app.recovered.restore() })
  expect(editor().selection.main.head).toBe(6)
})

it("does not put a copy over a document whose file is gone, which is only here", async () => {
  await start()
  bindings.ReadDocument.mockRejectedValue(new Error('"note.md" is no longer in this workspace'))
  bindings.RefreshWorkspace.mockResolvedValue({ ...workspace, tree: [] })
  await act(async () => { window.dispatchEvent(new Event("focus")) })
  await waitFor(() => expect(app.isGone(document.path)).toBe(true))
  await act(async () => { await app.recovered.restore() })
  expect(app.documents[0]?.content).toBe("one\ntwo")
  expect(app.recovered.offer?.refusal).toContain("Save or close it")
})

it("stops comparing once another document is in front, and still offers the text", async () => {
  await start()
  await act(async () => { await app.recovered.compare() })
  expect(app.recovered.comparison).not.toBeNull()
  act(() => app.activateDocument(document.path))
  expect(app.recovered.comparison).toBeNull()
  expect(app.recovered.offer?.id).toBe("left")
})
