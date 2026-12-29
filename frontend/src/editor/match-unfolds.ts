import { foldedRanges, unfoldEffect } from "@codemirror/language"
import { EditorState, type StateEffect } from "@codemirror/state"

/** A selection made in a fold opens it. The editor does so only for a caret
    inside one, and a search result that ends where the fold ends has its caret
    on the edge: found, and not to be seen. */
export const selectionUnfolds = EditorState.transactionExtender.of((tr) => {
  if (!tr.selection || tr.docChanged) return null
  const effects: StateEffect<unknown>[] = []
  for (const { from, to, empty } of tr.selection.ranges) {
    if (empty) continue
    foldedRanges(tr.startState).between(from, to, (foldFrom, foldTo) => {
      if (foldFrom < from && foldTo > from) effects.push(unfoldEffect.of({ from: foldFrom, to: foldTo }))
    })
  }
  return effects.length ? { effects } : null
})
