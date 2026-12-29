import { EditorState } from "@codemirror/state"

import { documentText } from "@/editor/file-line-breaks"
import { leadingMark } from "@/editor/leading-mark"
import { lineSeparatorOf, withLineBreaksOf } from "@/lib/line-breaks"

/** The text of a document no editor shows, with something typed into it, and
    where the caret then is. By CodeMirror, which counts and writes line breaks
    just as the editor of that document would. */
export function typeIntoText(content: string, text: string, caretIn: (state: EditorState) => { anchor: number; head: number }) {
  const separator = lineSeparatorOf(content)
  const opened = EditorState.create({ doc: content, extensions: [EditorState.lineSeparator.of(separator), leadingMark] })
  const placed = opened.update({ selection: caretIn(opened) }).state
  const typed = placed.update(placed.replaceSelection(withLineBreaksOf(text, separator))).state
  return { content: documentText(typed), caret: typed.selection.main.head, length: typed.doc.length }
}
