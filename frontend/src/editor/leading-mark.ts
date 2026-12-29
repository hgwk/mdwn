import { type ChangeSpec, ChangeSet, EditorSelection, EditorState, MapMode, RangeSet, StateField, Transaction } from "@codemirror/state"
import { Decoration, EditorView } from "@codemirror/view"
import type { MarkdownConfig } from "@lezer/markdown"

/**
 * The byte order mark some programs begin a file with. It is the file's, not
 * the text's, and nobody can see it: so nothing the reader does goes before it
 * or takes it away, and none comes into a file that had none. A change from
 * outside, and undo, still write whatever they write.
 */
const mark = "\ufeff"

/** Where the reader's text begins: past the mark, if there is one. */
export const textStart = ({ doc }: { doc: EditorState["doc"] }) => doc.sliceString(0, 1) === mark ? 1 : 0

/** What puts the mark back in its place after a change that reached it. */
function repair(tr: Transaction, marked: boolean): ChangeSpec[] {
  const found: ChangeSpec[] = []
  const kept = marked ? tr.changes.mapPos(0, 1, MapMode.TrackAfter) : null
  let inPlace = kept === 0
  if (kept) found.push({ from: kept, to: kept + 1 })
  // One that came with the text put in: a file pasted whole, or the first line copied.
  tr.changes.iterChanges((_fromA, _toA, from, _toB, inserted) => {
    const at = inserted.line(1).length ? 0 : 1
    if (inserted.sliceString(at, at + 1) !== mark || !marked && from + at > 0) return
    if (marked && from + at === 0) inPlace = true
    else found.push({ from: from + at, to: from + at + 1 })
  })
  if (marked && !inPlace) found.push({ from: 0, insert: mark })
  return found
}

const keepsTheMark = EditorState.transactionFilter.of((tr) => {
  if (tr.annotation(Transaction.addToHistory) === false) return tr
  const marked = textStart(tr.startState) === 1
  const changes = ChangeSet.of(tr.docChanged ? repair(tr, marked) : [], tr.changes.newLength)
  if (!changes.empty && changes.apply(tr.newDoc).eq(tr.startState.doc)) return []
  const { ranges, mainIndex } = tr.newSelection.map(changes, 1)
  const before = marked && ranges.some(({ from }) => from === 0)
  if (changes.empty && !before) return tr
  const selection = !before ? tr.newSelection.map(changes, 1) : EditorSelection.create(
    ranges.map(({ anchor, head }) => EditorSelection.range(Math.max(1, anchor), Math.max(1, head))), mainIndex)
  return [tr, { changes, selection, sequential: true }]
})

const hidden = RangeSet.of(Decoration.replace({}).range(0, 1))
const unseen = StateField.define({
  create: (state) => textStart(state) ? hidden : Decoration.none,
  update: (value, tr) => tr.docChanged ? textStart(tr.state) ? hidden : Decoration.none : value,
  provide: (field) => EditorView.decorations.from(field),
})

/** The first line is read as if it began past the mark. */
export const pastTheMark: MarkdownConfig = {
  parseBlock: [{
    name: "ByteOrderMark", before: "LinkReference",
    parse(cx, line) {
      if (cx.lineStart > 0 || line.basePos > 0 || !line.text.startsWith(mark)) return false
      line.moveBase(1)
      return null
    },
  }],
}

export const leadingMark = [
  keepsTheMark, unseen,
  EditorView.clipboardOutputFilter.of((text) => text.startsWith(mark) ? text.slice(1) : text),
]
