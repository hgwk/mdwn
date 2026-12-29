import { foldedRanges } from "@codemirror/language"
import { type EditorView, keymap } from "@codemirror/view"

/**
 * An arrow key goes into a table, a diagram, a formula or a block of HTML that
 * is drawn in place of its text, which shows the text to be edited. On its own
 * the editor takes such a block for a gap between two lines and steps over it,
 * so without a pointer its text was out of reach.
 */
function into(view: EditorView, down: boolean): boolean {
  const { doc, selection } = view.state
  if (selection.ranges.length > 1 || !selection.main.empty) return false
  const line = doc.lineAt(selection.main.head)
  const next = line.number + (down ? 1 : -1)
  if (next < 1 || next > doc.lines) return false
  const block = view.lineBlockAt(doc.line(next).from)
  // A block drawn over lines holds a widget where a line holds its text; a
  // folded section begins on the line it is folded under, which does not.
  if (!block.widget || block.to === block.from) return false
  const lands = view.moveVertically(selection.main, down).head
  if (down ? lands <= block.to : lands >= block.from) return false
  let anchor = down ? block.from : doc.lineAt(block.to).from
  // Not into what a disclosure hides, which would open it: to its summary.
  if (!down) foldedRanges(view.state).between(anchor, anchor, (from) => { anchor = Math.min(anchor, doc.lineAt(from).from) })
  view.dispatch({ selection: { anchor }, scrollIntoView: true, userEvent: "select" })
  return true
}

export const drawnBlockArrows = keymap.of([
  { key: "ArrowDown", run: (view) => into(view, true) },
  { key: "ArrowUp", run: (view) => into(view, false) },
])
