// @vitest-environment jsdom
import { drawSelection, EditorView } from "@codemirror/view"
import { expect, it } from "vitest"

import { sourceTheme } from "@/editor/source-theme"

/** Behind the text, what is selected was hidden by the grey of a code block. */
it("draws what is selected over the ground of code, and lets clicks through", () => {
  const editor = new EditorView({ doc: "code", extensions: [drawSelection(), sourceTheme], parent: document.body })
  const layer = getComputedStyle(editor.dom.querySelector(".cm-selectionLayer")!)

  expect([Number(layer.zIndex) > 0, layer.pointerEvents]).toEqual([true, "none"])
  editor.destroy()
})
