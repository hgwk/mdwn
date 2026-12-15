import { codeFolding, foldable, foldEffect, foldedRanges, foldKeymap, syntaxTree, unfoldEffect } from "@codemirror/language"
import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"

import { calloutFolding, isCalloutOpening } from "@/editor/callout-fold"

/**
 * A heading's section folds away under it, as in Obsidian: a chevron shows in
 * the margin beside a heading when the pointer is over it, and stays while the
 * section is folded. Cmd-Alt-[ and Cmd-Alt-] fold and unfold where the caret
 * is. Folding is only how the document is shown: nothing in it changes.
 */

/** The folded range that starts on the line at pos, if there is one. */
function foldedOn(state: EditorState, lineFrom: number, lineTo: number) {
  let found: { from: number, to: number } | null = null
  foldedRanges(state).between(lineFrom, lineTo, (from, to) => {
    if (from >= lineFrom && from <= lineTo) found = { from, to }
  })
  return found as { from: number, to: number } | null
}

class Chevron extends WidgetType {
  constructor(readonly folded: boolean) { super() }
  eq(other: Chevron) { return other.folded === this.folded }
  toDOM(view: EditorView) {
    const chevron = document.createElement("span")
    chevron.className = "cm-md-fold"
    if (this.folded) chevron.className = "cm-md-fold cm-md-fold-closed"
    chevron.setAttribute("aria-hidden", "true")
    chevron.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      toggleSectionAt(view, view.posAtDOM(chevron))
    })
    return chevron
  }
  ignoreEvent() { return true }
}

export function toggleSectionAt(view: EditorView, pos: number) {
  const line = view.state.doc.lineAt(pos)
  const folded = foldedOn(view.state, line.from, line.to)
  if (folded) {
    view.dispatch({ effects: unfoldEffect.of(folded) })
    return
  }
  const range = foldable(view.state, line.from, line.to)
  if (range) view.dispatch({ effects: foldEffect.of(range) })
}

const open = Decoration.widget({ widget: new Chevron(false), side: -1 })
const closed = Decoration.widget({ widget: new Chevron(true), side: -1 })

function chevrons(view: EditorView): DecorationSet {
  const found: Range<Decoration>[] = []
  const { state } = view
  // A fold splits the visible ranges, and a block spanning the split is met
  // in both: one chevron per line.
  const seen = new Set<number>()
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (node) => {
        const callout = node.name === "Blockquote" && isCalloutOpening(state.doc.lineAt(node.from).text)
        if (!callout && !/^ATXHeading\d$/.test(node.name)) return node.name === "Document"
        const line = state.doc.lineAt(node.from)
        if (seen.has(line.from)) return false
        seen.add(line.from)
        if (foldedOn(state, line.from, line.to)) found.push(closed.range(line.from))
        else if (foldable(state, line.from, line.to)) found.push(open.range(line.from))
        return false
      },
    })
  }
  return Decoration.set(found, true)
}

const foldChanged = (update: ViewUpdate) =>
  update.transactions.some((tr) => tr.effects.some((e) => e.is(foldEffect) || e.is(unfoldEffect)))

const headingChevrons = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = chevrons(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || foldChanged(update)) this.decorations = chevrons(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })

export const headingFolding = [
  codeFolding({ placeholderText: "…" }),
  calloutFolding,
  headingChevrons,
  keymap.of(foldKeymap),
]
