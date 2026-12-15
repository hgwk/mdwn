import { historyField } from "@codemirror/commands"
import { foldState } from "@codemirror/language"
import { EditorState, type Extension } from "@codemirror/state"

import { documentText } from "@/editor/file-line-breaks"
import { keepHistory, recallHistory } from "@/lib/editor-history"
import { lineSeparatorOf } from "@/lib/line-breaks"

/** What a document keeps of its editor while its tab is in the background:
    the undo history and the folded sections. */
const keptFields = { history: historyField, folds: foldState }

/** The editor state for a document coming to the front: the one it had when
    its tab was last in front, if the text is still what that was written
    against, and a fresh one otherwise. `restored` says which. */
export function stateForDocument(session: number | undefined, content: string, extensions: Extension[]) {
  const kept = session === undefined ? null : recallHistory(session, content, lineSeparatorOf(content))
  return {
    restored: kept !== null,
    state: kept ? EditorState.fromJSON(kept, { extensions }, keptFields) : EditorState.create({ doc: content, extensions }),
  }
}

/** Keeps a document's editor state as its tab goes to the background. */
export function keepDocumentState(session: number, state: EditorState) {
  keepHistory(session, documentText(state), state.lineBreak, state.toJSON(keptFields))
}
