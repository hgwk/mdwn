// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

/** The commands are tested on their own next door; this is only that the keys
    reach them in the mounted editor, ahead of the default keymap's Mod-i. */
describe("formatting keys in the source editor", () => {
  afterEach(cleanup)

  it.each([
    ["b", "say **this** now"],
    ["i", "say *this* now"],
    ["k", "say [this]() now"],
    ["l", "- [ ] say this now"],
  ])("Mod-%s formats the selection", (key, written) => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentSession={1} content="say this now" onChange={onChange} />)
    const content = view.container.querySelector<HTMLElement>(".cm-content")!
    const editor = EditorView.findFromDOM(content)!
    editor.dispatch({ selection: { anchor: 4, head: 8 } })

    // jsdom is not a Mac, so Mod is Control here.
    fireEvent.keyDown(content, { key, ctrlKey: true })

    expect(onChange).toHaveBeenLastCalledWith(written)
  })
})
