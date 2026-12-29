// @vitest-environment jsdom
import { act, render, renderHook } from "@testing-library/react"
import { undoDepth } from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { beforeEach, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { frontEditor } from "@/lib/front-editor"
import { forgetHistories, keepHistory, lastSeen } from "@/lib/editor-history"
import { bindings, openedWorkspace, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")
const { useClosedTabs } = await import("@/hooks/use-closed-tabs")
const { useForgetClosed } = await import("@/hooks/use-forget-closed")

const paths = ["/w/a.md", "/w/b.md"]
const [a, b] = paths
const folder = {
  path: "/w", name: "w", identity: "/w",
  tree: paths.map((path) => ({ name: path.slice(3), path, relative: path.slice(3), isDir: false, label: 0 })),
}

beforeEach(() => {
  resetBindings()
  forgetHistories()
  bindings.ReadDocument.mockImplementation(async (path: string) => ({ path, name: path.slice(3), content: "text", version: "v1", identity: path, readOnly: false }))
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(folder))
  bindings.ReopenWorkspace.mockResolvedValue(folder)
})

function useApp() {
  const workspace = useWorkspace()
  const closed = useClosedTabs(workspace)
  useForgetClosed(workspace)
  return { ...workspace, closed }
}
async function open(app: () => ReturnType<typeof useApp>) {
  await act(async () => { await app().openWorkspace() })
  for (const path of paths) await act(async () => { await app().openDocument(path) })
}

it("keeps nothing of a closed document's editor, and all of the others'", async () => {
  const { result } = renderHook(useApp)
  await open(() => result.current)
  const [first, second] = paths.map((path) => result.current.sessionIdForPath(path)!)
  for (const session of [first, second]) keepHistory(session, "text", "\n", EditorState.create({ doc: "text" }))

  await act(async () => { result.current.replaceDocuments((all) => all.map((each) => ({ ...each }))) })
  expect(lastSeen(first)).toBe("text")
  await act(async () => { await result.current.closed.close(a) })
  expect(lastSeen(first)).toBeUndefined()
  expect(lastSeen(second)).toBe("text")
})

/** Its editor hands its state over as it goes, in the same breath. */
it("keeps nothing of the one in front, and it comes back with its text and an undo of its own", async () => {
  let app!: ReturnType<typeof useApp>
  function Page() {
    app = useApp()
    const shown = app.documents.find(({ path }) => path === app.activePath)
    const session = shown && app.sessionIdForPath(shown.path)
    return <div id={DOCUMENT_PANEL_ID}>
      {shown && <SourceMarkdownEditor key={session} documentSession={session} content={shown.content} onChange={() => {}} />}
    </div>
  }
  render(<Page />)
  await open(() => app)
  const session = app.sessionIdForPath(b)!
  act(() => frontEditor()!.dispatch({ changes: { from: 0, insert: "x" }, userEvent: "input.type" }))
  expect(undoDepth(frontEditor()!.state)).toBe(1)

  await act(async () => { await app.closed.close(b) })
  expect(lastSeen(session)).toBeUndefined()
  await act(async () => { await app.closed.reopen() })
  expect(app.sessionIdForPath(b)).not.toBe(session)
  expect(undoDepth(frontEditor()!.state)).toBe(0)
})
