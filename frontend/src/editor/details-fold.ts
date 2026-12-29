import { foldedRanges, foldService } from "@codemirror/language"
import { type EditorState, StateField, type Text, type Transaction } from "@codemirror/state"

import { FenceTracker, mayMoveBlocks } from "@/editor/fences"

/**
 * A disclosure - <details> with a <summary> - folds to its summary, by the same
 * folding a heading's section and a callout have. What it hides is Markdown in
 * lines of its own, between two blocks of HTML, so its extent is read from the
 * text: from the end of </summary> to the line its </details> ends.
 */

export interface Disclosure {
  /** The start of the line it begins on. */
  at: number
  /** What folds away. */
  from: number
  to: number
  /** Written to be shown open. */
  open: boolean
}

const tags = /<(details)\b[^>]*>|<\/(details|summary)\s*>/gi
/** The line with what only looks like a tag blanked: code, and comments. */
const withoutCode = (text: string) => text.replace(/(`+)[^`]+\1|<!--.*?-->/g, (match) => " ".repeat(match.length))

function disclosuresIn(doc: Text): Disclosure[] {
  const found: Disclosure[] = []
  const waiting: { at: number | null, from: number | null, open: boolean }[] = []
  const fences = new FenceTracker()
  let pos = 0
  // A blank line ends the block of HTML, and a summary after it is not beside its tag.
  let blankAt = -1
  for (const lines = doc.iterLines(); !lines.next().done; pos += lines.value.length + 1) {
    const text = lines.value
    if (!text.trim()) blankAt = pos
    if (fences.step(text) !== null || !text.includes("<")) continue
    const line = withoutCode(text)
    for (const tag of line.matchAll(tags)) {
      const end = tag.index + tag[0].length
      const last = waiting.at(-1)
      if (tag[1]) {
        waiting.push({ at: /^ {0,3}$/.test(line.slice(0, tag.index)) ? pos : null, from: null, open: /\sopen\b/i.test(tag[0]) })
      } else if (tag[2].toLowerCase() === "summary") {
        if (last && last.at !== null && last.from === null && blankAt < last.at) last.from = pos + end
      } else if (last) {
        waiting.pop()
        if (last.at !== null && last.from !== null && !line.slice(end).trim()) {
          found.push({ at: last.at, from: last.from, to: pos + text.length, open: last.open })
        }
      }
    }
  }
  return found.sort((a, b) => a.at - b.at)
}

/** Whether an edit could have made one, ended one or moved where it folds. */
function mayMove(tr: Transaction, value: readonly Disclosure[]): boolean {
  const named = ({ doc }: EditorState, from: number, to: number) =>
    /details|summary/i.test(doc.sliceString(doc.lineAt(from).from, doc.lineAt(to).to))
  let may = mayMoveBlocks(tr, value.map(({ at, from }) => ({ from: at, to: from })), /details|summary/i)
  tr.changes.iterChangedRanges((fromA, toA, from, to) => {
    may ||= named(tr.startState, fromA, toA) || named(tr.state, from, to)
  })
  return may
}

export const disclosureField = StateField.define<Disclosure[]>({
  create: (state) => disclosuresIn(state.doc),
  update(value, tr) {
    if (!tr.docChanged) return value
    if (mayMove(tr, value)) return disclosuresIn(tr.state.doc)
    const { changes } = tr
    return value.map((each) => ({ ...each, at: changes.mapPos(each.at), from: changes.mapPos(each.from), to: changes.mapPos(each.to) }))
  },
})

export const disclosures = (state: EditorState): readonly Disclosure[] => state.field(disclosureField, false) ?? []

/** The disclosure that begins on the line starting at lineFrom. */
export const detailsRange = (state: EditorState, lineFrom: number) =>
  disclosures(state).find(({ at }) => at === lineFrom) ?? null

export function isFolded(state: EditorState, { from, to }: { from: number, to: number }): boolean {
  let folded = false
  foldedRanges(state).between(from, to, (foldFrom) => { folded ||= foldFrom === from })
  return folded
}

export const detailsFolding = [
  disclosureField,
  // From the line it begins on, and the line its summary ends on.
  foldService.of((state, lineFrom, lineTo) =>
    disclosures(state).find(({ at, from }) => at === lineFrom || (from >= lineFrom && from <= lineTo)) ?? null),
]
