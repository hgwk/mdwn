import { EditorSelection } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { withoutTrailingBreak } from "@/editor/selected-lines"

/** The marks that wrap a selection when typed over it, each with its close. */
const pairs: Record<string, string> = {
  "(": ")", "[": "]", "{": "}", "`": "`", "*": "*", "_": "_", "~": "~", "=": "=", "\"": "\"",
}

/**
 * Typing a bracket, a backtick or an emphasis mark over selected text wraps the
 * text in it instead of replacing it, as Obsidian and most editors do.
 *
 * Deliberately not the other half of that habit, closing a bracket the moment it
 * is opened: that writes a character the reader never typed, which stays in the
 * file if they move on, and what reaches disk is what the reader typed. Wrapping
 * only happens when both ends were asked for - the mark was typed and the text
 * was chosen.
 */
export const wrapSelection = EditorView.inputHandler.of((view, _from, _to, text) => {
  const close = pairs[text]
  if (!close || view.state.readOnly || view.composing) return false
  const { state } = view
  if (state.selection.ranges.some((range) => range.empty)) return false
  view.dispatch(state.changeByRange((selected) => {
    const range = withoutTrailingBreak(state, selected)
    return {
      changes: [{ from: range.from, insert: text }, { from: range.to, insert: close }],
      range: EditorSelection.range(range.from + text.length, range.to + text.length),
    }
  }), { scrollIntoView: true, userEvent: "input.type" })
  return true
})
