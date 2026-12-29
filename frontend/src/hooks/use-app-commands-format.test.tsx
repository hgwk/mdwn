// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { openSearchPanel, search } from "@codemirror/search"
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { formatShortcuts } from "@/lib/shortcuts"

const SetAvailableCommands = vi.hoisted(() => vi.fn(async (_commands: string[]) => {}))
let fromMenu: (command: string) => void = () => {}
vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: (_: string, run: typeof fromMenu) => { fromMenu = run; return () => {} } }))
vi.mock("../../wailsjs/go/main/App", () => ({ SetAvailableCommands, SaveImage: vi.fn() }))
const { useAppCommands } = await import("@/hooks/use-app-commands")

const format = formatShortcuts.map((entry) => entry.command)
const use = (overrides = {}) => renderHook(() => useAppCommands(
  { resolvingUnsaved: false, workspaceOpen: true, openTabs: 1, documentOpen: true, modals: {}, ...overrides } as never))
const offered = () => SetAvailableCommands.mock.calls.at(-1)![0].filter((command) => format.includes(command))

/** The Format menu acts on the text the caret is in, once, and on nothing when
    the caret is anywhere else. */
describe("the Format menu", () => {
  let panel: HTMLElement
  let view: EditorView
  const open = (extensions: Parameters<typeof EditorState.create>[0] = {}) => {
    view = new EditorView({ parent: panel, state: EditorState.create({ doc: "word", selection: { anchor: 0, head: 4 }, extensions: [markdownWriting(), search()], ...extensions }) })
    view.focus()
  }
  beforeEach(() => {
    panel = document.body.appendChild(document.createElement("div"))
    panel.id = DOCUMENT_PANEL_ID
    SetAvailableCommands.mockClear()
  })
  afterEach(() => { cleanup(); view.destroy(); panel.remove() })

  it("runs on the document the caret is in", () => {
    open()
    use()
    expect(offered()).toEqual(format)
    act(() => fromMenu("bold"))
    expect(view.state.doc.toString()).toBe("**word**")
    act(() => fromMenu("heading-2"))
    expect(view.state.doc.toString()).toBe("## **word**")
  })

  it("does not answer a key the editor has answered a second time", () => {
    open()
    use()
    const goesOn = fireEvent.keyDown(view.contentDOM, { key: "b", keyCode: 66, ctrlKey: true })
    expect(goesOn).toBe(false)
    expect(view.state.doc.toString()).toBe("**word**")
  })

  it("is dimmed, and changes nothing, while the find field has the focus", async () => {
    open()
    use()
    act(() => { openSearchPanel(view); panel.querySelector<HTMLInputElement>(".cm-search input")!.focus() })
    await act(async () => { await new Promise((done) => setTimeout(done)) })
    expect(offered()).toEqual([])
    for (const command of format) act(() => fromMenu(command))
    fireEvent.keyDown(document.activeElement!, { key: "b", keyCode: 66, ctrlKey: true })
    expect(view.state.doc.toString()).toBe("word")
  })

  it("is dimmed with a dialog up, with no document, and in one that cannot be changed", () => {
    open()
    use({ modals: { searching: true } })
    expect(offered()).toEqual([])
    act(() => fromMenu("bold"))
    cleanup()
    use({ documentOpen: false })
    expect(offered()).toEqual([])
    cleanup()
    view.destroy()
    open({ doc: "word", extensions: [markdownWriting(), EditorState.readOnly.of(true)] })
    use()
    expect(offered()).toEqual([])
    act(() => fromMenu("bold"))
    expect(view.state.doc.toString()).toBe("word")
  })
})
