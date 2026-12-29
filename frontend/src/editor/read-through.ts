import { ensureSyntaxTree, language, syntaxTree } from "@codemirror/language"
import type { EditorState } from "@codemirror/state"
import type { Command, EditorView } from "@codemirror/view"
import type { Tree } from "@lezer/common"

/**
 * The editor reads a long document a piece at a time, and may not have come to
 * what a command is about to change, or only to the first half of it. A list
 * cut off there left its sub-items behind when it was moved, and a table lost a
 * column from half its rows. So what writes by the syntax reads first, and
 * writes nothing on a Mac too busy to have read it by then.
 */

/** How long a key may wait, in milliseconds. */
const patience = 1000

/** The syntax with the whole of the block at a position in it - a list with all
    its items - or null when that could not be read in time. */
export function readThrough(state: EditorState, pos: number): Tree | null {
  const end = Date.now() + patience
  for (let ahead = 10_000; ; ahead *= 2) {
    const upto = Math.min(state.doc.length, pos + ahead)
    const tree = ensureSyntaxTree(state, upto, Math.max(0, end - Date.now()))
    // The last block read may go on past where the reading stopped.
    if (!tree || upto === state.doc.length || tree.topNode.childAfter(pos)?.nextSibling) return tree
  }
}

/** Reads the blocks the selection is in, for whatever looks at the state next. */
export function readSelection(view: EditorView): boolean {
  if (!view.state.facet(language)) return true
  const { ranges } = view.state.selection
  const tree = readThrough(view.state, ranges[ranges.length - 1].to)
  if (tree && tree !== syntaxTree(view.state)) view.dispatch({})
  return tree !== null
}

/** A command that writes by the syntax, and what the key does when that could
    not be read: nothing, unless told otherwise. */
export const onceRead = (run: Command, unread: Command = () => true): Command =>
  (view) => (view.state.readOnly || readSelection(view) ? run(view) : unread(view))
