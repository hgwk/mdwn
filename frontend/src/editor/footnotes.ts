import { EditorSelection, type EditorState, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { insideCode } from "@/editor/in-code"
import { textRedraws } from "@/editor/redraw"

/**
 * Footnotes, as Obsidian and GitHub write them: "[^note]" in the text, and
 * "[^note]: what it says" on a line of its own. The parser does not know them,
 * so they are found by their shape outside code. Off the caret's line a
 * reference is drawn as its label, raised; pressing it goes to the note, and
 * pressing the note's label goes back to where it was cited. Only drawn over:
 * the text stays the reader's.
 */

// Not after a backslash: "\\[^1]" was escaped to be read as itself.
export const footnote = /(?<!\\)\[\^([^\]\s]+)\](:)?/g

const reference = Decoration.mark({ class: "cm-md-footnote" })
const note = Decoration.mark({ class: "cm-md-footnote-note" })
/** On the caret's line: the text at its own size, still Cmd-clickable. */
const written = Decoration.mark({ class: "cm-md-footnote-written" })
const hidden = Decoration.replace({})

function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    for (let line = state.doc.lineAt(range.from).number; line <= state.doc.lineAt(range.to).number; line += 1) lines.add(line)
  }
  return lines
}

function footnotes(view: EditorView): DecorationSet {
  const { state } = view
  const revealed = revealedLines(state)
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      if (!line.text.includes("[^")) continue
      for (const match of line.text.matchAll(footnote)) {
        const start = line.from + match.index
        const end = start + match[0].length
        if (insideCode(state, start)) continue
        const definition = match[2] === ":" && match.index === line.text.search(/\S/)
        if (definition) {
          found.push(note.range(start, end - 1))
          continue
        }
        // On the caret's line it is text being written, at the text's size.
        if (revealed.has(line.number)) {
          found.push(written.range(start, end - (match[2] ? 1 : 0)))
          continue
        }
        const close = end - (match[2] ? 1 : 0)
        found.push(reference.range(start, close), hidden.range(start, start + 2), hidden.range(close - 1, close))
      }
    }
  }
  return Decoration.set(found, true)
}

/** Where "[^label]" is defined, or with `definition` false, where it is first
    cited. */
export function footnoteTarget(state: EditorState, label: string, definition: boolean): number | null {
  const text = state.doc.toString()
  const marker = `[^${label}]`
  for (let at = text.indexOf(marker); at >= 0; at = text.indexOf(marker, at + 1)) {
    const line = state.doc.lineAt(at)
    const isDefinition = text[at + marker.length] === ":" && at === line.from + line.text.search(/\S/)
    if (isDefinition === definition && text[at - 1] !== "\\" && !insideCode(state, at)) return at
  }
  return null
}

export const liveFootnotes = [
  ViewPlugin.fromClass(class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = footnotes(view) }
    update(update: ViewUpdate) {
      if (update.selectionSet || textRedraws(update)) this.decorations = footnotes(update.view)
    }
  }, { decorations: (plugin) => plugin.decorations }),
  EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0 || event.shiftKey || event.altKey) return false
      const drawn = event.target instanceof Element ? event.target.closest(".cm-md-footnote, .cm-md-footnote-note, .cm-md-footnote-written") : null
      if (!drawn) return false
      const pos = view.posAtDOM(drawn)
      const line = view.state.doc.lineAt(pos)
      const toNote = !drawn.classList.contains("cm-md-footnote-note")
      // On the line being written a press places the caret, as with a link -
      // a note's own label included, or it could only be edited from the keys.
      if (revealedLines(view.state).has(line.number) && !event.metaKey && !event.ctrlKey) return false
      // The press lands inside the label, past the hidden "[^", so the footnote
      // is the one on the line that holds the position.
      // One in a drawn table stands for no position, and carries its own.
      const label = drawn.getAttribute("data-footnote") ?? [...line.text.matchAll(footnote)]
        .find((match) => line.from + match.index <= pos && pos < line.from + match.index + match[0].length)?.[1]
      const target = label ? footnoteTarget(view.state, label, toNote) : null
      if (target === null) return false
      event.preventDefault()
      view.dispatch({ selection: EditorSelection.cursor(target), effects: EditorView.scrollIntoView(target, { y: "center" }) })
      return true
    },
  }),
]
