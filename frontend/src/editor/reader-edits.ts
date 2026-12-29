import { type ChangeSet, StateEffect, StateField, type Text, Transaction } from "@codemirror/state"

/**
 * Where the reader has edited since their undo history began.
 *
 * An agent's edit elsewhere in the document leaves those places as they were,
 * and undo can still take the reader's edits back and nothing else. One that
 * reaches them does not: undo would put a word back beside the one that
 * replaced it, or a paragraph back that is there again already.
 */
interface Edited {
  from: number
  to: number
  /** What was there, which undo puts back. */
  removed: readonly string[]
}

export const forgetReaderEdits = StateEffect.define<null>()

export const readerEdits = StateField.define<readonly Edited[]>({
  create: () => [],
  update(edits, tr) {
    if (tr.effects.some((effect) => effect.is(forgetReaderEdits))) return []
    if (!tr.docChanged) return edits
    const next = edits.map((edit) => ({ ...edit, from: tr.changes.mapPos(edit.from, -1), to: tr.changes.mapPos(edit.to, 1) }))
    // The same mark that keeps a change out of the history.
    if (tr.annotation(Transaction.addToHistory) !== false) {
      tr.changes.iterChanges((fromA, toA, from, to) => {
        const wasTheirs = fromA === toA || edits.some((edit) => edit.from <= fromA && toA <= edit.to)
        next.push({ from, to, removed: wasTheirs ? [] : [tr.startState.doc.sliceString(fromA, toA)] })
      })
    }
    return joined(next)
  },
})

function joined(edits: Edited[]): Edited[] {
  const apart: Edited[] = []
  for (const edit of edits.sort((a, b) => a.from - b.from)) {
    const last = apart[apart.length - 1]
    if (last && edit.from <= last.to) {
      last.to = Math.max(last.to, edit.to)
      if (edit.removed.length) last.removed = [...last.removed, ...edit.removed]
    } else apart.push({ ...edit })
  }
  return apart
}

/**
 * Whether a change of the document to another text reaches a place the reader
 * edited. Only beside it does not, unless it puts back what they took out, or
 * takes out what they put in: a line that has others like it near it could as
 * well be one of those, and a comparison names one place of several.
 */
export function reachesReaderEdits(edits: readonly Edited[], changes: ChangeSet, doc: Text): boolean {
  if (!edits.length) return false
  const isAnchor = linesToHoldOnTo(edits, doc, changes.apply(doc))
  const places: { from: number; to: number; first: number; last: number }[] = []
  let added = "", taken = ""
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const [first, last] = couldBeAnywhereIn(from, to, doc, isAnchor)
    places.push({ from, to, first, last })
    // One thing put back can be told as several changes.
    added += inserted.toString()
    taken += doc.sliceString(from, to)
  })
  return edits.some((edit) => {
    const overlaps = places.some(({ from, to }) => edit.from === edit.to
      ? from <= edit.from && edit.from <= to
      : edit.from < to && from < edit.to || from === to && edit.from < from && from < edit.to)
    if (overlaps) return true
    const now = doc.sliceString(edit.from, edit.to)
    // Right beside a line break the reader put in, it stands on a line that is
    // there because of it, and would be joined to one beside it.
    if (now.includes("\n") && places.some(({ from, to }) => from === edit.to || to === edit.from)) return true
    const shares = (one: string, other: string, apart: RegExp) => edit.removed.some((text) => sharesAny(text, one, apart)) || sharesAny(now, other, apart)
    if (places.some(({ first, last }) => edit.from <= last && first <= edit.to) && shares(added, taken, /\n/)) return true
    // In one line it is enough that a word is the same.
    const line = doc.lineAt(edit.from)
    return places.some(({ from, to }) => from <= line.to && line.from <= to) && shares(added, taken, /\s+/)
  })
}

function couldBeAnywhereIn(from: number, to: number, doc: Text, isAnchor: (number: number) => boolean): [number, number] {
  let above = doc.lineAt(from), below = doc.lineAt(to)
  while (above.number > 1 && !isAnchor(above.number)) above = doc.line(above.number - 1)
  while (below.number < doc.lines && !isAnchor(below.number)) below = doc.line(below.number + 1)
  // The end of a line and the start of the next are one place to a comparison.
  return [above.from - 1, below.to + 1]
}

/** The lines there is only one of, before and after, and the reader left alone. */
function linesToHoldOnTo(edits: readonly Edited[], doc: Text, next: Text) {
  const times = [doc, next].map((text) => {
    const found = new Map<string, number>()
    for (const line of text.iterLines()) found.set(line, (found.get(line) ?? 0) + 1)
    return found
  })
  return (number: number) => {
    const line = doc.line(number)
    return times.every((found) => found.get(line.text) === 1)
      && !edits.some((edit) => edit.from <= line.to && line.from <= edit.to)
  }
}

function sharesAny(one: string, other: string, apart: RegExp): boolean {
  if (!one || !other) return false
  const [ours, theirs] = [one, other].map((text) => text.split(apart).map((part) => part.trim()).filter(Boolean))
  if (!ours.length || !theirs.length) return /\n/.test(one) && /\n/.test(other) || one.includes(other) || other.includes(one)
  return ours.some((part) => other.includes(part)) || theirs.some((part) => one.includes(part))
}
