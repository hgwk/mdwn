import { foldEffect } from "@codemirror/language"
import type { EditorView } from "@codemirror/view"

import { calloutsWrittenFolded } from "@/editor/callout-fold"
import { disclosures } from "@/editor/details-fold"

/**
 * Folds what is written to open folded: a callout marked "-", and a disclosure
 * without "open", as a browser shows one. Called once, the first time a
 * document is shown: the editor is built again for every visit, and folding on
 * each one undid the reader's own unfolding. Never over the caret, which would
 * leave it hidden in the fold.
 */
export function foldWhatIsWrittenFolded(view: EditorView) {
  const { state } = view
  const effects = [...calloutsWrittenFolded(state), ...disclosures(state).filter(({ open }) => !open)]
    .filter(({ from, to }) => !state.selection.ranges.some(({ head }) => head > from && head <= to))
    // In the order they stand, which folding several at once asks for.
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .map(({ from, to }) => foldEffect.of({ from, to }))
  if (effects.length) view.dispatch({ effects })
}
