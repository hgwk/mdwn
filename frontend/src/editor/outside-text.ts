import { history } from "@codemirror/commands"
import { type ChangeSpec, type Compartment, EditorState, Transaction } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

import { documentText } from "@/editor/file-line-breaks"
import { holdPlace } from "@/editor/held-place"
import { forgetReaderEdits, reachesReaderEdits, readerEdits } from "@/editor/reader-edits"
import { undoStaysRight } from "@/editor/undo-beside-merge"
import { lineSeparatorOf } from "@/lib/line-breaks"

type Marking = typeof import("@/editor/outside-marking")
let marking: Marking | null = null

/** The code that finds and marks what changed outside. The first screen does
    without it: asked for as an editor is built, it is there long before a file
    can change under that editor. */
export async function loadOutsideMarking() {
  marking ??= await import("@/editor/outside-marking")
}

export const outsideMarking = () => marking

/** A merge: the reader's text, the one both sides began from, the other's, and the two put together. */
interface Merge { mine: string; base: string; theirs: string; text: string }
let merge: Merge | null = null

/** Has a merge go to the editor with what it was made of, so that undo can be
    tried out on it. */
export function withMergeKnown(known: Merge, take: () => void) {
  merge = known
  try { take() } finally { merge = null }
}

/** Whether the reader can go on undoing over this change. */
function undoCanStay(state: EditorState, content: string, changes: ChangeSpec): boolean {
  const tried = merge?.text === content && documentText(state) === merge.mine
    ? undoStaysRight(state, changes, merge.base, merge.theirs) : null
  return tried ?? !reachesReaderEdits(state.field(readerEdits), state.changes(changes), state.doc)
}

interface Reconfigured { lineSeparator: Compartment; undoHistory: Compartment }

/** Brings the editor to text that came from outside it - the file changed on
    disk, or the reader chose the version there - and marks what differs. Undo
    never takes it back, and takes back the reader's own edits as long as it
    did not reach any of them; see reader-edits. */
export function takeTextFromOutside(
  editor: EditorView, content: string, { lineSeparator, undoHistory }: Reconfigured, anotherDocument = false,
) {
  // Chosen again only for text from outside: the reader's own edits always
  // read back exactly under the current separator, and deleting lines must not
  // flip which ending is most common and reset the editor under them.
  const separator = lineSeparatorOf(content)
  const sameBreaks = editor.state.lineBreak === separator
  if (!sameBreaks) editor.dispatch({ effects: lineSeparator.reconfigure(EditorState.lineSeparator.of(separator)) })
  const outside = documentText(editor.state) === content ? null : {
    ...(marking
      ? marking.takeOutsideText(editor.state, editor.state.toText(content), marking.marking)
      : { changes: { from: 0, to: editor.state.doc.length, insert: content } }),
    annotations: Transaction.addToHistory.of(false),
  }
  // A line-ending-only replacement can leave CodeMirror's Text value unchanged
  // after the facet is reconfigured but is still a new byte source from disk:
  // undo must not cross it either.
  const keepsHistory = sameBreaks && !anotherDocument && (!outside
    || undoCanStay(editor.state, content, outside.changes ?? []))
  if (!keepsHistory) {
    editor.dispatch({ effects: undoHistory.reconfigure([]) })
    editor.dispatch({ effects: [undoHistory.reconfigure(history()), forgetReaderEdits.of(null)] })
  }
  if (!outside) return
  holdPlace(editor)
  // Last: in an update that followed at once, CodeMirror would look for the
  // line to hold at the top of the pane by the old offset and the new heights.
  editor.dispatch(outside)
}

/** Whether text from outside would change the line a syllable is being composed
    on. Its characters would be drawn anew under the input method, which then
    writes the syllable a second time. */
export function wouldBreakComposition(editor: EditorView, content: string): boolean {
  if (!editor.composing) return false
  const { state } = editor
  const { from, to } = state.doc.lineAt(state.selection.main.head)
  const changes = marking?.takeOutsideText(state, state.toText(content)).changes
  return !changes || Boolean(state.changes(changes).touchesRange(from, to))
}
