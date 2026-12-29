import { codeFolding, foldable, foldEffect, foldedRanges, foldKeymap, syntaxTree, unfoldEffect } from "@codemirror/language"
import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"

import { calloutFolding, isCalloutOpening } from "@/editor/callout-fold"
import { detailsFolding, detailsRange, disclosures, isFolded } from "@/editor/details-fold"
import { selectionUnfolds } from "@/editor/match-unfolds"
import { textRedraws } from "@/editor/redraw"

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
  toDOM(view: EditorView) { return foldChevron(view, this.folded, (chevron) => view.posAtDOM(chevron)) }
  ignoreEvent() { return true }
}

/** A chevron that folds and unfolds what begins on the line at `place`. */
export function foldChevron(view: EditorView, folded: boolean, place: (chevron: HTMLElement) => number): HTMLElement {
  const chevron = document.createElement("span")
  chevron.className = "cm-md-fold"
  if (folded) chevron.className = "cm-md-fold cm-md-fold-closed"
  chevron.setAttribute("aria-hidden", "true")
  chevron.addEventListener("mousedown", (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    toggleSectionAt(view, place(chevron))
  })
  return chevron
}

export function toggleSectionAt(view: EditorView, pos: number) {
  const line = view.state.doc.lineAt(pos)
  // The editor holds still the first line that is whole on screen. With this
  // one partly over the top, that is the line after what opens, and what opened
  // was out of sight above.
  const staysInView = EditorView.scrollIntoView(line.from)
  const details = detailsRange(view.state, line.from)
  const folded = details ? isFolded(view.state, details) && details : foldedOn(view.state, line.from, line.to)
  if (folded) {
    view.dispatch({ effects: [unfoldEffect.of(folded), staysInView] })
    return
  }
  const range = foldable(view.state, line.from, line.to)
  if (!range) return
  // A caret in what closes goes to the line it closes under, or it would be
  // typing where nothing shows.
  const { head } = view.state.selection.main
  const selection = head > range.from && head <= range.to ? { anchor: range.from } : undefined
  view.dispatch({ selection, effects: [foldEffect.of({ from: range.from, to: range.to }), staysInView] })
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
        if (node.name === "HTMLBlock") {
          for (const each of disclosures(state)) {
            if (each.at < state.doc.lineAt(node.from).from || each.at > node.to || seen.has(each.at)) continue
            seen.add(each.at)
            found.push((isFolded(state, each) ? closed : open).range(each.at))
          }
          return false
        }
        const callout = node.name === "Blockquote" && isCalloutOpening(state.doc.lineAt(node.from).text)
        // A callout may stand in a quote, or in another callout.
        const within = node.name === "Document" || node.name === "Blockquote"
        if (!callout && !/^ATXHeading\d$/.test(node.name)) return within
        const line = state.doc.lineAt(node.from)
        if (seen.has(line.from)) return within
        seen.add(line.from)
        if (foldedOn(state, line.from, line.to)) found.push(closed.range(line.from))
        else if (foldable(state, line.from, line.to)) found.push(open.range(line.from))
        return within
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
    if (textRedraws(update) || foldChanged(update)) this.decorations = chevrons(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })

export const headingFolding = [
  codeFolding({ placeholderText: "…" }),
  calloutFolding,
  detailsFolding,
  selectionUnfolds,
  headingChevrons,
  keymap.of(foldKeymap),
]
