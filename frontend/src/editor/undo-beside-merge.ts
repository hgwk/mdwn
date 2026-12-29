import { history, undo } from "@codemirror/commands"
import { type ChangeSpec, EditorState, StateEffect, Transaction } from "@codemirror/state"

/**
 * Whether undo still takes the reader's edits back, and only those, once a merge
 * has put another program's changes beside them. Tried out rather than worked
 * out: where one blank line stands among others, a comparison cannot tell which
 * of them the reader put in.
 *
 * Null when it cannot be said: the text the edits began from is not one that
 * undo comes by, or there are older edits below it.
 */
export function undoStaysRight(state: EditorState, changes: ChangeSpec, base: string, theirs: string): boolean | null {
  // The history alone, or all that is drawn would be worked out at each step.
  const plain = state.update({ effects: StateEffect.reconfigure.of([history(), EditorState.lineSeparator.of(state.lineBreak)]) }).state
  const [from, to] = [state.toText(base), state.toText(theirs)]
  let before = plain
  let after = plain.update({ changes, annotations: Transaction.addToHistory.of(false) }).state
  while (!before.doc.eq(from)) {
    const [olderBefore, olderAfter] = [undone(before), undone(after)]
    if (!olderBefore || !olderAfter) return null
    before = olderBefore
    after = olderAfter
  }
  if (!after.doc.eq(to)) return false
  return undone(before) ? null : true
}

function undone(state: EditorState): EditorState | null {
  let next: EditorState | null = null
  undo({ state, dispatch: (transaction) => { next = transaction.state } })
  return next
}
