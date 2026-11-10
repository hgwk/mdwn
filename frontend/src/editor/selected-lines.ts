import { type EditorState, type SelectionRange } from "@codemirror/state"

/**
 * A selection without the line break it ends on.
 *
 * A triple-click, or Shift+Down from a line's start, selects a line together
 * with its break, so the selection ends at the start of the next line. Read
 * literally, a command then also acts on that next line - made it a task, or
 * put a closing mark at its start - when the reader chose one line.
 */
export function withoutTrailingBreak(state: EditorState, range: SelectionRange): { from: number; to: number } {
  const { from, to } = range
  if (to <= from) return { from, to }
  const end = state.doc.lineAt(to)
  if (to !== end.from || state.doc.lineAt(from).number === end.number) return { from, to }
  return { from, to: Math.max(from, state.doc.line(end.number - 1).to) }
}
