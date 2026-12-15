import type { EditorView } from "@codemirror/view"

import { ClipboardGetText } from "../../wailsjs/runtime/runtime"

/**
 * Cmd+Shift+V pastes the clipboard's plain text, as it is, where Cmd+V turns
 * formatted text into Markdown. The text is read through the app rather than
 * the web view, whose own paste cannot be asked for by a key: the earlier way,
 * marking the next paste as plain, never saw a paste in the native window.
 */
export function pastePlain(view: EditorView): boolean {
  if (view.state.readOnly) return false
  void ClipboardGetText().then((text) => {
    if (!text || !view.dom.isConnected || view.state.readOnly) return
    view.dispatch(view.state.replaceSelection(text.replace(/\r\n?|\n/g, view.state.lineBreak)), {
      scrollIntoView: true, userEvent: "input.paste",
    })
  }).catch(() => undefined)
  return true
}
