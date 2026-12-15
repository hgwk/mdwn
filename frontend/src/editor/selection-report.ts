import { ViewPlugin } from "@codemirror/view"

import { announceSelection } from "@/lib/selection-count"

/** Tells the footer what is selected, as the selection changes, and that
    nothing is once this editor goes. The text is read only if it is wanted. */
export const selectionReport = ViewPlugin.define(() => ({
  update(update) {
    if (!update.selectionSet && !update.docChanged) return
    const { state } = update
    const { ranges } = state.selection
    announceSelection(ranges.every((range) => range.empty) ? null
      : () => ranges.map((range) => state.sliceDoc(range.from, range.to)).join("\n"))
  },
  destroy() { announceSelection(null) },
}))
