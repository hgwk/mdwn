import { type ChangeSet, type ChangeSpec, type EditorState, type Extension, StateEffect, StateField, type Text, type TransactionSpec } from "@codemirror/state"

import { COMPARED_BREAK } from "@/lib/line-breaks"
import { diffLines, type LineHunk } from "@/lib/line-diff"

/**
 * Which lines of the document another program changed while it was open here.
 *
 * Each mark carries the lines that stood in its place, so the text before is
 * the text now with the marks undone. That is what the next change from outside
 * is compared with: changes gather without a position drifting, one undone
 * outside takes its mark along, and what the reader typed is in both texts and
 * so is never marked.
 *
 * A mark goes when the reader edits a line it is on - that line is now theirs,
 * and they have seen it - or takes the marks away. Time, scrolling past and
 * saving do not count: none of them says it was read. Kept in memory only.
 */
export interface OutsideChange {
  kind: "added" | "modified" | "deleted"
  /** The start of its first line and the end of its last. Lines that were
      removed have none, and the mark is at the end of the line before them. */
  from: number
  to: number
  /** Removed from above the first line, where there is no line before. */
  above?: boolean
  /** The lines that were there. */
  before: readonly string[]
}

export const setOutsideChanges = StateEffect.define<readonly OutsideChange[]>()

export const outsideChangesField = StateField.define<readonly OutsideChange[]>({
  create: () => [],
  update(marks, tr) {
    for (const effect of tr.effects) if (effect.is(setOutsideChanges)) return effect.value
    return tr.docChanged && marks.length ? marks.flatMap((mark) => afterEdit(mark, tr.changes, tr.startState.doc)) : marks
  },
})

export function outsideChanges(state: EditorState): readonly OutsideChange[] {
  return state.field(outsideChangesField, false) ?? []
}

/** What is left of a mark after the reader's own edit, where it now is. */
export function afterEdit(mark: OutsideChange, changes: ChangeSet, before: Text): OutsideChange[] {
  if (mark.kind === "deleted") {
    if (mark.above) return [mark]
    const at = changes.mapPos(mark.from, 1)
    return [{ ...mark, from: at, to: at }]
  }
  if (!changes.touchesRange(mark.from, mark.to)) {
    return [{ ...mark, from: changes.mapPos(mark.from, 1), to: changes.mapPos(mark.to, -1) }]
  }
  // Nothing stood where these lines are, so each is a change by itself and the
  // others keep their mark. Changed lines answer to the old ones together.
  if (mark.kind !== "added") return []
  const kept: OutsideChange[] = []
  const [first, last] = [before.lineAt(mark.from).number, before.lineAt(mark.to).number]
  let going = false
  for (let number = first; number <= last; number += 1) {
    const line = before.line(number)
    const edited = Boolean(changes.touchesRange(line.from, line.to))
    if (!edited) {
      const [from, to] = [changes.mapPos(line.from, 1), changes.mapPos(line.to, -1)]
      if (going) kept[kept.length - 1].to = to
      else kept.push({ kind: "added", from, to, before: [] })
    }
    going = !edited
  }
  return kept
}

/** The change that brings the document to the text on disk, touching only what
    differs - so the caret, the folds and the scroll stay by their own text -
    and the marks for all that has changed outside so far. What draws them is
    installed with the first ones. */
export function takeOutsideText(state: EditorState, text: Text, drawing: Extension = []): TransactionSpec {
  const now = linesOf(state.doc)
  const next = linesOf(text)
  const before = linesBefore(state)
  const marks = diffLines(before, next).map((hunk) => markFor(hunk, text, before))
  return {
    changes: diffLines(now, next).map((hunk) => changeFor(hunk, state.doc, text)),
    effects: [
      ...(state.field(outsideChangesField, false) ? [] : [StateEffect.appendConfig.of([outsideChangesField, drawing])]),
      setOutsideChanges.of(marks),
    ],
  }
}

/** The document as it was before the changes marked in it. */
export function textBeforeOutsideChanges(state: EditorState): string {
  return linesBefore(state).join(state.lineBreak)
}

function linesOf(text: Text): string[] {
  return [...text.iterLines()]
}

function linesBefore(state: EditorState): string[] {
  const now = linesOf(state.doc)
  const lines: string[] = []
  let at = 0
  for (const mark of outsideChanges(state)) {
    // Up to and with the line before those removed, or up to the changed ones.
    const first = mark.above ? 0 : state.doc.lineAt(mark.from).number - (mark.kind === "deleted" ? 0 : 1)
    for (; at < first; at += 1) lines.push(now[at])
    for (const line of mark.before) lines.push(line)
    if (mark.kind !== "deleted") at = state.doc.lineAt(mark.to).number
  }
  for (; at < now.length; at += 1) lines.push(now[at])
  return lines
}

function markFor({ fromA, toA, fromB, toB }: LineHunk, text: Text, before: readonly string[]): OutsideChange {
  const old = before.slice(fromA, toA)
  if (fromB === toB) {
    const at = fromB ? text.line(fromB).to : 0
    return { kind: "deleted", from: at, to: at, above: fromB === 0, before: old }
  }
  return { kind: fromA === toA ? "added" : "modified", from: text.line(fromB + 1).from, to: text.line(toB).to, before: old }
}

/** A hunk as a change of the document. The line break that goes with added or
    removed lines is the one before them, or after them at the very top. */
function changeFor({ fromA, toA, fromB, toB }: LineHunk, doc: Text, text: Text): ChangeSpec {
  if (fromA < toA && fromB < toB) {
    const [from, to] = [doc.line(fromA + 1).from, doc.line(toA).to]
    const [start, end] = [text.line(fromB + 1).from, text.line(toB).to]
    return withinLines(doc.sliceString(from, to, COMPARED_BREAK), text.sliceString(start, end, COMPARED_BREAK), from, start, text)
  }
  if (fromA === toA) {
    const [start, end] = [text.line(fromB + 1).from, text.line(toB).to]
    return fromA
      ? { from: doc.line(fromA).to, insert: text.slice(start - 1, end) }
      : { from: 0, insert: text.slice(start, end + 1) }
  }
  const [from, to] = [doc.line(fromA + 1).from, doc.line(toA).to]
  return fromA ? { from: from - 1, to } : { from, to: to + 1 }
}

/** Only the characters that differ, so a caret in the rest of the line stays. */
function withinLines(old: string, next: string, from: number, start: number, text: Text): ChangeSpec {
  let head = 0
  let tail = 0
  const shorter = Math.min(old.length, next.length)
  while (head < shorter && old[head] === next[head]) head += 1
  while (tail < shorter - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail += 1
  return { from: from + head, to: from + old.length - tail, insert: text.slice(start + head, start + next.length - tail) }
}
