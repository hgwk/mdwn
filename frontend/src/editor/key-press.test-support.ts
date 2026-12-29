import { ensureSyntaxTree } from "@codemirror/language"
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView, runScopeHandlers } from "@codemirror/view"

import { markdownWriting } from "@/editor/markdown-writing"

const codes: Record<string, number> = { Enter: 13, Backspace: 8, Tab: 9, ArrowUp: 38, ArrowDown: 40, b: 66, i: 73, k: 75, 0: 48, 3: 51 }

/** The text after pressing the keys in the whole editor, so what is tested is
    the binding that wins and not a command on its own. A caret is written "|",
    or "¦" in text that holds pipes; a selection is written ‹like this›. */
export function pressing(marked: string, ...keys: string[]): string {
  const caretMark = marked.includes("¦") ? "¦" : "|"
  const selected = marked.includes("‹")
  const from = marked.indexOf(selected ? "‹" : caretMark)
  const to = selected ? marked.indexOf("›") - 1 : from
  const doc = selected ? marked.replace(/[‹›]/g, "") : marked.replace(caretMark, "")
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: EditorSelection.range(from, to), extensions: markdownWriting() }),
  })
  for (const chord of keys) {
    ensureSyntaxTree(view.state, view.state.doc.length, 1000)
    const key = chord.replace(/^(?:Mod-|Alt-|Shift-)+/, "")
    const init = { key, keyCode: codes[key], ctrlKey: chord.includes("Mod-"), altKey: chord.includes("Alt-"), shiftKey: chord.includes("Shift-") }
    runScopeHandlers(view, new KeyboardEvent("keydown", init), "editor")
  }
  const { from: start, to: end } = view.state.selection.main
  const text = view.state.doc.toString()
  view.destroy()
  if (start === end) return text.slice(0, start) + caretMark + text.slice(start)
  return `${text.slice(0, start)}‹${text.slice(start, end)}›${text.slice(end)}`
}
