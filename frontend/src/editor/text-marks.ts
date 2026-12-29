import type { ChangeSpec, EditorState, SelectionRange, StateCommand } from "@codemirror/state"
import { EditorSelection } from "@codemirror/state"

import { marksAround, type Marks } from "@/editor/emphasis"
import { insideCodeBlock } from "@/editor/in-code"
import { textOfLines, type Span } from "@/editor/selected-lines"

/**
 * Strikethrough, highlight and inline code: one mark either side of the text,
 * put in and taken away as bold is.
 */
interface Mark { text: string, node?: string }

export const toggleStrikethrough: StateCommand = (target) => toggle(target, { text: "~~", node: "Strikethrough" })
/** Not Markdown the parser knows, so found by its marks alone. */
export const toggleHighlight: StateCommand = (target) => toggle(target, { text: "==" })
export const toggleInlineCode: StateCommand = (target) => toggle(target, { text: "`", node: "InlineCode" })

function toggle({ state, dispatch }: Parameters<StateCommand>[0], mark: Mark): boolean {
  if (state.readOnly) return false
  dispatch(state.update(state.changeByRange((range) => around(state, range, mark)), { scrollIntoView: true, userEvent: "input.format" }))
  return true
}

function around(state: EditorState, range: SelectionRange, mark: Mark): { changes?: ChangeSpec, range: SelectionRange } {
  if (insideCodeBlock(state, range.from)) return { range }
  const outer = marksOf(state, range, mark)
  const word = range.empty ? state.wordAt(range.head) : null
  const inWord = word && word.from < range.head && range.head < word.to
  const pieces = outer ? [range] : inWord ? [word] : range.empty ? [] : textOfLines(state, range)
  if (!pieces.length) {
    if (!range.empty) return { range }
    return { changes: { from: range.head, insert: mark.text + mark.text }, range: EditorSelection.cursor(range.head + mark.text.length) }
  }
  const marks = outer ? [outer] : pieces.map((piece) => marksOf(state, piece, mark))
  const adding = marks.some((found) => !found)
  const change = state.changes(adding
    ? pieces.flatMap((piece, index) => (marks[index] ? [] : wrap(state, piece, mark)))
    : marks.flatMap((found) => [found!.open, found!.close]))
  if (range.empty) return { changes: change, range: EditorSelection.cursor(change.mapPos(range.head)) }
  const side = adding && pieces.length > 1 ? -1 : 1
  return {
    changes: change,
    range: EditorSelection.range(change.mapPos(pieces[0].from, side), change.mapPos(pieces[pieces.length - 1].to, side === 1 ? -1 : 1)),
  }
}

function wrap(state: EditorState, { from, to }: Span, { text }: Mark): ChangeSpec[] {
  // Code that holds a backtick is fenced by a run longer than any in it.
  const runs = text === "`" ? state.sliceDoc(from, to).match(/`+/g) ?? [] : []
  const marker = text.repeat(1 + Math.max(0, ...runs.map((run) => run.length)))
  return [{ from, insert: marker }, { from: to, insert: marker }]
}

function marksOf(state: EditorState, { from, to }: Span, { text, node }: Mark): Marks | null {
  if (node) return marksAround(state, from, to, node)
  const line = state.doc.lineAt(from)
  if (to > line.to) return null
  // The pairs on the line, in the order Markdown would close them.
  for (const pair of line.text.matchAll(/==(?=\S)(?:(?!==).)+==/g)) {
    const open = line.from + pair.index
    const close = open + pair[0].length
    const inside = from === to ? open < from && to < close : open <= from && to <= close
    if (inside) return { open: { from: open, to: open + text.length }, close: { from: close - text.length, to: close } }
  }
  return null
}
