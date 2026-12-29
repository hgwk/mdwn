import { ensureSyntaxTree, syntaxTree } from "@codemirror/language"
import { EditorSelection, type ChangeSpec, type EditorState, type SelectionRange, type StateCommand } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"

import { codeSpanAt, insideCodeBlock } from "@/editor/in-code"
import { textOfLines, type Span } from "@/editor/selected-lines"

/**
 * Bold and italic, each a plain edit of the marks around the text asked for.
 *
 * Bold and italic share one asterisk run: two are bold, one is italic, three are
 * both. Toggling counts the run on each side, so italicising bold text adds one
 * asterisk rather than taking one of bold's away.
 *
 * Within code an asterisk is a character of the code, so inline code is marked as
 * a whole and a code block is left as it is.
 */
export const toggleBold: StateCommand = (target) => toggleEmphasis(target, 2)
export const toggleItalic: StateCommand = (target) => toggleEmphasis(target, 1)

type Weight = 1 | 2
/** The marks either side of emphasised text. */
export interface Marks { open: Span, close: Span }

const nodeName = (weight: Weight) => (weight === 2 ? "StrongEmphasis" : "Emphasis")
const has = (run: number, weight: Weight) => (weight === 2 ? run >= 2 : run % 2 === 1)

function toggleEmphasis({ state, dispatch }: Parameters<StateCommand>[0], weight: Weight): boolean {
  if (state.readOnly) return false
  dispatch(state.update(
    state.changeByRange((range) => (range.empty ? atCaret(state, range.head, weight) : overSelection(state, range, weight))),
    { scrollIntoView: true, userEvent: "input.format" },
  ))
  return true
}

interface Edit { changes?: ChangeSpec, range: SelectionRange }

/** With nothing selected the key is pressed to start bold text, to end it, or
    on a word that should be bold or plain, as in a word processor. */
function atCaret(state: EditorState, pos: number, weight: Weight): Edit {
  if (insideCodeBlock(state, pos)) return { range: EditorSelection.cursor(pos) }
  const code = codeSpanAt(state, pos)
  const before = runAt(state, pos, -1, 0)
  const after = runAt(state, pos, 1, state.doc.length)
  if (!code && has(after, weight) && opened(state, pos, weight)) {
    // An empty pair is taken back; the end of the words is stepped past.
    if (has(before, weight)) return { changes: { from: pos - weight, to: pos + weight }, range: EditorSelection.cursor(pos - weight) }
    if (before === 0) return { range: EditorSelection.cursor(pos + weight) }
  }
  const word = code ?? state.wordAt(pos)
  const inWord = word && word.from < pos && pos < word.to ? word : null
  const marks = marksAround(state, pos, pos, nodeName(weight)) ?? (inWord && marksOf(state, inWord, weight))
  const changes = marks ? [marks.open, marks.close] : inWord && wrap(state, inWord, weight)
  if (changes) return { changes, range: EditorSelection.cursor(state.changes(changes).mapPos(pos)) }
  const marker = "*".repeat(weight)
  return { changes: { from: pos, insert: marker + marker }, range: EditorSelection.cursor(pos + weight) }
}

/** Whether a run before the caret on its line is still waiting for its close.
    A run with a space on both sides, as a list's asterisk has, opens nothing. */
function opened(state: EditorState, pos: number, weight: Weight): boolean {
  const text = state.sliceDoc(state.doc.lineAt(pos).from, pos)
  let open = false
  for (const run of text.matchAll(/\*+/g)) {
    const alone = /^\s?$/.test(text.charAt(run.index - 1)) && /\s/.test(text.charAt(run.index + run[0].length))
    if (!alone && has(run[0].length, weight)) open = !open
  }
  return open
}

function overSelection(state: EditorState, selected: SelectionRange, weight: Weight): Edit {
  // Emphasis cannot begin or end on a space, nor run from one block into the
  // next, so each line's own text is marked.
  const around = marksAround(state, selected.from, selected.to, nodeName(weight))
  const pieces = around ? [{ from: selected.from, to: selected.to }] : outsideCode(state, textOfLines(state, selected))
  if (!pieces.length) return { range: selected }
  const marks = around ? [around] : pieces.map((piece) => marksOf(state, piece, weight))
  const adding = marks.some((found) => !found)
  const changes = adding
    ? pieces.flatMap((piece, index) => (marks[index] ? [] : wrap(state, piece, weight)))
    : marks.flatMap((found) => [found!.open, found!.close])
  const change = state.changes(changes)
  // One piece stays selected inside its marks; several take theirs along, so
  // the first and the last read the same when the key is pressed again.
  const side = adding && pieces.length > 1 ? -1 : 1
  return {
    changes: change,
    range: EditorSelection.range(change.mapPos(pieces[0].from, side), change.mapPos(pieces[pieces.length - 1].to, side === 1 ? -1 : 1)),
  }
}

/** The same pieces, none of them ending within code. */
function outsideCode(state: EditorState, pieces: Span[]): Span[] {
  return pieces.filter((piece) => !insideCodeBlock(state, piece.from)).map(({ from, to }) => ({
    from: codeSpanAt(state, from)?.from ?? from,
    to: codeSpanAt(state, to)?.to ?? to,
  }))
}

/** Marks around a piece of text, in place of any the same inside it: bold
    within bold closes it instead. */
function wrap(state: EditorState, { from, to }: Span, weight: Weight): ChangeSpec[] {
  const marker = "*".repeat(weight)
  const changes: ChangeSpec[] = [{ from, insert: marker }]
  tree(state, to).iterate({
    from, to,
    enter: (node) => {
      if (node.name !== nodeName(weight) || node.from < from || node.to > to) return
      const inner = marksOfNode(node.node)
      if (inner) changes.push(inner.open, inner.close)
    },
  })
  changes.push({ from: to, insert: marker })
  return changes
}

/** The marks a piece of text has: as Markdown reads them, or written against it
    where Markdown does not - "**제목(부제)**은" is not bold to it. */
function marksOf(state: EditorState, { from, to }: Span, weight: Weight): Marks | null {
  const around = marksAround(state, from, to, nodeName(weight))
  if (around) return around
  const inside = Math.min(runAt(state, from, 1, to), runAt(state, to, -1, from))
  const between = state.sliceDoc(from + inside, to - inside)
  if (has(inside, weight) && to - from > 2 * inside && !between.includes("*".repeat(weight))) {
    return { open: { from, to: from + weight }, close: { from: to - weight, to } }
  }
  const outside = Math.min(runAt(state, from, -1, 0), runAt(state, to, 1, state.doc.length))
  if (has(outside, weight)) return { open: { from: from - weight, to: from }, close: { from: to, to: to + weight } }
  return null
}

/** The marks of the node of that name around a caret or a range. */
export function marksAround(state: EditorState, from: number, to: number, name: string): Marks | null {
  for (let node: SyntaxNode | null = tree(state, to).resolveInner(from, 1); node; node = node.parent) {
    if (node.name !== name || node.to < to) continue
    // A caret against the outside of the marks is not in the text.
    if (from === to && node.from === from) continue
    return marksOfNode(node)
  }
  return null
}

function marksOfNode(node: SyntaxNode): Marks | null {
  const [open, close] = [node.firstChild, node.lastChild]
  return open && close ? { open: { from: open.from, to: open.to }, close: { from: close.from, to: close.to } } : null
}

const tree = (state: EditorState, upto: number) => ensureSyntaxTree(state, upto, 50) ?? syntaxTree(state)

/** How many asterisks run from pos in the given direction, stopping at limit. */
function runAt(state: EditorState, pos: number, step: 1 | -1, limit: number): number {
  let count = 0
  let at = step === 1 ? pos : pos - 1
  while (count < 3 && (step === 1 ? at < limit : at >= limit) && state.sliceDoc(at, at + 1) === "*") {
    count += 1
    at += step
  }
  return count
}
