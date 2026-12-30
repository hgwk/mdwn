import { type EditorState, type Extension, StateEffect, StateField, Transaction } from "@codemirror/state"
import { EditorView, type ViewUpdate } from "@codemirror/view"

import { textStart } from "@/editor/leading-mark"

/**
 * When Markdown is shown as it is written. A document is something to read
 * until the reader puts the caret somewhere in it, by pressing there, with the
 * keys or by typing; then what is under the caret shows its Markdown, and only
 * that. A caret nobody put there - where a document opens, where a jump to a
 * heading lands - shows none.
 *
 * Everything drawn in place of its text asks here, so that none of it has a
 * rule of its own.
 */

/** Says outright whether the caret is where the reader put it. */
export const placeCaret = StateEffect.define<boolean>()

const placed = StateField.define<boolean>({
  create: (state) => !state.selection.main.empty || state.selection.main.head > textStart(state),
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(placeCaret)) return effect.value
    const event = tr.annotation(Transaction.userEvent)
    if (event === undefined) return value && (tr.docChanged || tr.startState.selection.eq(tr.newSelection))
    // What a syllable being composed stands in is not to be drawn again until
    // it is done: see compositionend below.
    if (value || tr.isUserEvent("input.type.compose")) return value
    if (tr.selection) return true
    // Ticking a box or changing a table writes away from the caret.
    let here = false
    tr.changes.iterChangedRanges((_fromA, _toA, from, to) => {
      here ||= tr.newSelection.ranges.some((range) => range.from <= to && range.to >= from)
    })
    return here
  },
})

/** An editor without the field, as a test's may be, shows what is at its caret. */
const isPlaced = (state: EditorState) => state.field(placed, false) ?? true

/** Whether the reader's caret or selection reaches into it. */
export const isTouched = (state: EditorState, from: number, to: number) =>
  isPlaced(state) && state.selection.ranges.some((range) => range.from <= to && range.to >= from)

/** The lines that show their Markdown. */
export function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  if (!isPlaced(state)) return lines
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number
    for (let line = state.doc.lineAt(range.from).number; line <= last; line += 1) lines.add(line)
  }
  return lines
}

/** Whether what shows its Markdown may be something else now. */
export const caretChanged = (tr: Transaction) =>
  tr.selection !== undefined || tr.state.field(placed, false) !== tr.startState.field(placed, false)

export const caretMoved = (update: ViewUpdate) => update.selectionSet || update.transactions.some(caretChanged)

const place = (view: EditorView) => { if (!isPlaced(view.state)) view.dispatch({ effects: placeCaret.of(true) }) }

export const placedCaret: Extension = [
  placed,
  EditorView.domEventHandlers({
    // A press where the caret already is moves nothing, and still puts it there.
    mouseup(event, view) {
      if (event.button !== 0 || event.defaultPrevented || !view.hasFocus || isPlaced(view.state)) return
      if (view.posAtCoords({ x: event.clientX, y: event.clientY }) === view.state.selection.main.head) place(view)
    },
    compositionend(_event, view) {
      setTimeout(() => { if (view.dom.isConnected) place(view) })
    },
  }),
]
