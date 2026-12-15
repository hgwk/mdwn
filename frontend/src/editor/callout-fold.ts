import { foldEffect, foldService } from "@codemirror/language"
import type { EditorState, StateEffect } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

import { FenceTracker } from "@/editor/fences"
import { insideCode } from "@/editor/in-code"

/**
 * A callout folds to its title, as Obsidian's do: "> [!NOTE]-" opens folded
 * and "> [!NOTE]+" open, and either folds and unfolds by the chevron beside it
 * (heading-fold.ts draws it for anything foldable). Folding is only how the
 * document is shown; the "-" stays in the text as the reader wrote it.
 *
 * The extent is read from the text - the quote's lines that follow - rather
 * than the syntax tree, so a callout far down a long file can open folded
 * before the parser has reached it.
 */

const opening = /^\s*>\s?\[![A-Za-z]+\]([+-]?)/

function calloutRange(state: EditorState, lineFrom: number): { from: number, to: number } | null {
  const first = state.doc.lineAt(lineFrom)
  if (!opening.test(first.text)) return null
  let last = first
  while (last.number < state.doc.lines) {
    const next = state.doc.line(last.number + 1)
    if (!/^\s*>/.test(next.text)) break
    last = next
  }
  return last.number > first.number ? { from: first.to, to: last.to } : null
}

export const calloutFolding = foldService.of((state, lineFrom) =>
  insideCode(state, lineFrom) ? null : calloutRange(state, lineFrom))

/**
 * Folds the callouts written to open folded. Called once, the first time a
 * document is shown: the editor is built again for every visit, and folding on
 * each one undid the reader's own unfolding. Never inside fenced code, and
 * never over the caret, which would leave it hidden in the fold.
 */
export function foldCalloutsWrittenFolded(view: EditorView) {
  const effects: StateEffect<unknown>[] = []
  const fences = new FenceTracker()
  let pos = 0
  for (const iter = view.state.doc.iterLines(); !iter.next().done; pos += iter.value.length + 1) {
    if (fences.step(iter.value) !== null || opening.exec(iter.value)?.[1] !== "-") continue
    const range = calloutRange(view.state, pos)
    if (!range || view.state.selection.ranges.some((r) => r.head > range.from && r.head <= range.to)) continue
    effects.push(foldEffect.of(range))
  }
  if (effects.length) view.dispatch({ effects })
}

export const isCalloutOpening = (text: string) => opening.test(text)
