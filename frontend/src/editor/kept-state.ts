import { history, isolateHistory } from "@codemirror/commands"
import { foldState } from "@codemirror/language"
import { EditorState, type Extension, StateEffect } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

import { documentText } from "@/editor/file-line-breaks"
import { writtenMarkdown } from "@/editor/markdown-language"
import { outsideMarking } from "@/editor/outside-text"
import { disclosureField } from "@/editor/details-fold"
import { linkReferences } from "@/editor/link-references"
import { readerEdits } from "@/editor/reader-edits"
import { keepHistory, lastSeen, recallHistory } from "@/lib/editor-history"
import { editorPositionOf, rememberEditorPosition } from "@/lib/editor-position"
import { lineSeparatorOf } from "@/lib/line-breaks"
import type { MergedChanges } from "@/lib/merge-changes"

/** What a document keeps of its editor while its tab is in the background: the
    undo history and where the edits in it are, the folded sections, the places marked as changed outside, and what has been read of its Markdown,
    which takes a long document most of a second to read again. The rest - an
    open search, a completion, what is drawn over the text - starts afresh. */
const kept = (lineBreak: string) => [
  history(), readerEdits, foldState, writtenMarkdown, linkReferences, disclosureField, outsideMarking()?.outsideChangesField ?? [], EditorState.lineSeparator.of(lineBreak),
]

/** The editor state for a document coming to the front: the one it had when
    its tab was last in front, and a fresh one for a document not seen before.
    `restored` says which. It holds the text of that time: what has changed on
    disk since is brought in after, as it is while the tab is in front, so that
    it is marked and the caret, the folds and the scroll stay by their text. */
export function stateForDocument(session: number | undefined, content: string, extensions: Extension[]) {
  const marking = outsideMarking()
  content = (session === undefined || !marking ? undefined : lastSeen(session)) ?? content
  const held = session === undefined ? null : recallHistory(session, content, lineSeparatorOf(content))
  const marks = held && marking ? marking.outsideChanges(held) : []
  if (marking && marks.length) extensions = [...extensions, marking.markedAsBefore(marks)]
  return {
    restored: held !== null,
    state: held ? held.update({ effects: StateEffect.reconfigure.of(extensions) }).state : EditorState.create({ doc: content, selection: { anchor: content.startsWith("\ufeff") ? 1 : 0 }, extensions }),
  }
}

/** Keeps a document's editor state as its tab goes to the background. */
export function keepDocumentState(session: number, state: EditorState) {
  const { lineBreak } = state
  keepHistory(session, documentText(state), lineBreak, state.update({ effects: StateEffect.reconfigure.of(kept(lineBreak)) }).state)
}

const onScreen = new Map<number, EditorView>()

/** Says which editor shows a document, until the answer is called. */
export function showDocument(session: number, view: EditorView) {
  onScreen.set(session, view)
  return () => { if (onScreen.get(session) === view) onScreen.delete(session) }
}

/** Puts the disk's changes into a document as one more edit, in its editor or
    in what is kept of it while that is not on screen: undo takes them out again and leaves
    the reader's own edits, with the caret and the place on the words they were
    on. Which is right here and wrong for "use the version on disk", where the
    text the older edits were made in is gone. */
export function keepMergedState(session: number, mine: string, merged: MergedChanges) {
  const separator = lineSeparatorOf(mine)
  const view = onScreen.get(session)
  const before = view?.state ?? recallHistory(session, mine, separator) ?? EditorState.create({ doc: mine, extensions: kept(separator) })
  // A line break is one position in the editor, however it is written.
  const position = (offset: number) => separator === "\r\n" ? before.toText(mine.slice(0, offset)).length : offset
  const transaction = before.update({
    changes: merged.changes.map(({ from, to, insert }) => ({ from: position(from), to: position(to), insert: before.toText(insert) })),
    annotations: isolateHistory.of("full"),
  })
  const { state, changes } = transaction
  // In a file of mixed line breaks the two texts can be read as other lines
  // than either was, and a history of those would not fit them.
  if (lineSeparatorOf(merged.text) !== separator || before.lineBreak !== separator || !state.doc.eq(state.toText(merged.text))) return
  // Its caret and its place on screen go with the edit by themselves.
  if (view) return view.dispatch(transaction)
  keepDocumentState(session, state)
  const place = editorPositionOf(session)
  if (!place) return
  const moved = (offset: number) => changes.mapPos(Math.min(offset, before.doc.length), 1)
  rememberEditorPosition(session, {
    anchor: moved(place.anchor), head: moved(place.head), topOffset: moved(place.topOffset),
    scroll: null, documentLength: state.doc.length,
  })
}
