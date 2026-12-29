// @vitest-environment jsdom
import { undo } from "@codemirror/commands"
import { EditorView } from "@codemirror/view"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { forgetHistories } from "@/lib/editor-history"
import { disk, open, wait } from "./fake-disk.test-support"
import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

const { useKeepBoth } = await import("./use-keep-both")
const { renderHook } = await import("@testing-library/react")

beforeEach(() => { vi.useFakeTimers(); resetBindings(); forgetHistories() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it("undoes keeping both after the reader went to another tab and back before it was written", async () => {
  const path = "/w/a.md"
  const { result } = await open({ [path]: "one\n\ntwo\n\nthree\n", "/w/b.md": "other" }, "/w/b.md", path)
  const Editor = () => {
    const document = result.current.documents.find((item) => item.path === path)!
    return <SourceMarkdownEditor documentSession={result.current.sessionIdForPath(path)} content={document.content}
      onChange={(content) => result.current.updateDocument(path, content)} />
  }
  let editor = render(<Editor />)
  const view = () => EditorView.findFromDOM(editor.container.querySelector<HTMLElement>(".cm-editor")!)!
  const text = () => view().state.doc.toString()
  act(() => view().dispatch({ changes: { from: 0, insert: "MINE " }, selection: { anchor: 5 }, userEvent: "input.type" }))
  disk[path] = { ...disk[path], content: "one\n\ntwo\n\nTHEIRS\n" }
  // Asked, as another question was on screen; see outside-beside-edit.test.
  const question = document.body.appendChild(document.createElement("div"))
  question.setAttribute("role", "alertdialog")
  await wait(900)
  question.remove()
  const both = renderHook(() => useKeepBoth(result.current))
  await act(async () => { await vi.dynamicImportSettled() })
  act(() => both.result.current.preview())
  editor.unmount()

  const written = deferred<void>()
  const save = bindings.SaveDocument.getMockImplementation()!
  bindings.SaveDocument.mockImplementationOnce(async (...asked: unknown[]) => { await written.promise; return save(...asked) })
  act(() => { void both.result.current.keep() })
  // Back in front, with the write still on its way.
  editor = render(<Editor />)
  expect(text()).toBe("MINE one\n\ntwo\n\nthree\n")
  await act(async () => { written.resolve() })
  editor.rerender(<Editor />)

  expect(text()).toBe("MINE one\n\ntwo\n\nTHEIRS\n")
  expect(result.current.documents.find((item) => item.path === path)).toMatchObject({ content: text(), dirty: false })
  expect(view().state.selection.main.head).toBe(5)
  act(() => { undo(view()) })
  expect(text()).toBe("MINE one\n\ntwo\n\nthree\n")
  act(() => { undo(view()) })
  expect(text()).toBe("one\n\ntwo\n\nthree\n")
})
