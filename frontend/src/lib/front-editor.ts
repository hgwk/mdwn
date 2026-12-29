import { openSearchPanel } from "@codemirror/search"
import { EditorView } from "@codemirror/view"

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"

/** The editor in front of the reader, for what acts on its text. */
export function frontEditor(): EditorView | null {
  const element = document.querySelector<HTMLElement>(`#${DOCUMENT_PANEL_ID} .cm-editor`)
  return element ? EditorView.findFromDOM(element) : null
}

/** The same, when the caret is in its text and the text can be changed: not
    while the focus is in its find panel, or anywhere else in the window. */
export function caretEditor(): EditorView | null {
  const view = frontEditor()
  return view && !view.state.readOnly && view.contentDOM.contains(document.activeElement) ? view : null
}

/** The words selected in it, or none when the selection is empty or crosses
    lines: a search looks inside one line at a time. */
export function selectedWords(): string {
  const state = frontEditor()?.state
  if (!state) return ""
  const { from, to } = state.selection.main
  return to > state.doc.lineAt(from).to ? "" : state.sliceDoc(from, to).trim()
}

/** Where the caret is, and the text selected with the lines it is on. A line
    taken whole ends at the start of the next one, which is not part of it. None
    while two documents are compared: a side of that may be another file. */
export function selectionInFront() {
  const view = frontEditor()
  return !view || view.dom.closest(".mdwn-comparison") ? null : selectionOf(view)
}

/** The same in the documents side by side, with which of them it is in: 0 for
    the left one. Selecting in one lets go of what was selected in the other. */
export function selectionInComparison() {
  const panes = [...document.querySelectorAll<HTMLElement>(".mdwn-comparison .cm-editor")]
  for (const [side, pane] of panes.entries()) {
    const view = EditorView.findFromDOM(pane)
    if (view && !view.state.selection.main.empty) return { side, ...selectionOf(view) }
  }
  return null
}

function selectionOf({ state }: EditorView) {
  const { from, to, head } = state.selection.main
  return {
    caretLine: state.doc.lineAt(head).number,
    startLine: state.doc.lineAt(from).number,
    endLine: state.doc.lineAt(to > from ? to - 1 : to).number,
    text: state.sliceDoc(from, to),
  }
}

/** The lines selected, counted from 1, or none when nothing is. */
export function selectedLines(): { first: number; last: number } | null {
  const selected = selectionInFront()
  return selected?.text ? { first: selected.startLine, last: selected.endLine } : null
}

/** Find and replace from anywhere in the window. The editor's own key for it
    answers only while the caret is in the text. */
export function findInDocument() {
  const view = frontEditor()
  if (view) openSearchPanel(view)
}
