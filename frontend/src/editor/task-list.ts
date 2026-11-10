import { type ChangeSpec, type StateCommand } from "@codemirror/state"

import { withoutTrailingBreak } from "@/editor/selected-lines"

/** Indentation and any blockquote marks, then an optional list marker with its
    spacing, then an optional task box: the parts of a line this command reads
    and leaves in place. */
const listLine = /^((?:[ \t]*>[ \t]?)*[ \t]*)(?:([-*+]|\d{1,9}[.)])(\s+)(?:\[([ xX])\](?=\s|$))?)?/

/**
 * A line made a task, or a task checked or opened again, on every line the
 * selection touches. A plain line gains "- [ ] ", a list item gains a box after
 * its own marker, and a task's box flips between [ ] and [x]. Only those few
 * characters change; the rest of each line is the writer's and stays as it is.
 */
export const toggleTask: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const changes: ChangeSpec[] = []
  const seen = new Set<number>()
  for (const selected of state.selection.ranges) {
    const range = withoutTrailingBreak(state, selected)
    const first = state.doc.lineAt(range.from).number
    const last = state.doc.lineAt(range.to).number
    for (let number = first; number <= last; number += 1) {
      if (seen.has(number)) continue
      seen.add(number)
      const line = state.doc.line(number)
      // A blank line between tasks is a gap, not a task the reader asked for -
      // unless it is the only line, where starting a task is the point.
      if (first !== last && !line.text.trim()) continue
      changes.push(changeFor(line.from, line.text))
    }
  }
  const change = state.changes(changes)
  dispatch(state.update({
    changes: change,
    // Mapped forward, so a caret sitting where the box goes ends up after it.
    selection: state.selection.map(change, 1),
    scrollIntoView: true,
    userEvent: "input.format",
  }))
  return true
}

function changeFor(from: number, text: string): ChangeSpec {
  const [, indent, marker, spacing, box] = listLine.exec(text)!
  if (box !== undefined) {
    const at = from + indent.length + marker.length + spacing.length + 1
    return { from: at, to: at + 1, insert: box === " " ? "x" : " " }
  }
  if (marker !== undefined) {
    return { from: from + indent.length + marker.length + spacing.length, insert: "[ ] " }
  }
  return { from: from + indent.length, insert: "- [ ] " }
}
