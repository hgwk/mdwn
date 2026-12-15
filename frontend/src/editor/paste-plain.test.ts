// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

const clipboard = vi.fn()
vi.mock("../../wailsjs/runtime/runtime", () => ({ ClipboardGetText: () => clipboard(), BrowserOpenURL: vi.fn() }))
const { formattingKeymap } = await import("@/editor/formatting")
const { markdownWriting } = await import("@/editor/markdown-writing")

describe("Cmd+Shift+V", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("pastes the clipboard's plain text as it is", async () => {
    clipboard.mockResolvedValue("**not** converted\r\nsecond")
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "Note: ", selection: { anchor: 6 }, extensions: markdownWriting() }) })

    expect(formattingKeymap.find((entry) => entry.key === "Mod-Shift-v")!.run!(view)).toBe(true)

    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Note: **not** converted\nsecond"))
  })
})
