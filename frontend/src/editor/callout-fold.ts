import { foldService } from "@codemirror/language"
import type { EditorState } from "@codemirror/state"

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

const opening = /^\s*>[\s>]*\[![A-Za-z]+\]([+-]?)/
/** How many quotes a line is in, by its marks. */
const depthOf = (text: string) => /^[\s>]*/.exec(text)![0].replace(/\s/g, "").length

function calloutRange(state: EditorState, lineFrom: number): { from: number, to: number } | null {
  const first = state.doc.lineAt(lineFrom)
  if (!opening.test(first.text)) return null
  const depth = depthOf(first.text)
  let last = first
  while (last.number < state.doc.lines) {
    const next = state.doc.line(last.number + 1)
    if (depthOf(next.text) < depth) break
    last = next
  }
  return last.number > first.number ? { from: first.to, to: last.to } : null
}

export const calloutFolding = foldService.of((state, lineFrom) =>
  insideCode(state, lineFrom) ? null : calloutRange(state, lineFrom))

/** The callouts written to open folded, but for those inside fenced code. */
export function calloutsWrittenFolded(state: EditorState) {
  const found: { from: number, to: number }[] = []
  const fences = new FenceTracker()
  let pos = 0
  for (const iter = state.doc.iterLines(); !iter.next().done; pos += iter.value.length + 1) {
    if (fences.step(iter.value) !== null || opening.exec(iter.value)?.[1] !== "-") continue
    const range = calloutRange(state, pos)
    if (range) found.push(range)
  }
  return found
}

export const isCalloutOpening = (text: string) => opening.test(text)
