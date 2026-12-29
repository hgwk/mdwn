import { EditorSelection } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

/**
 * The blocks Obsidian's command palette can put in: a table, a callout, a
 * code block, a math block, a rule. Each goes on lines of its own - after the
 * caret's line when that line has text, in its place when the line is empty -
 * with the caret where the first thing is typed. An ordinary edit of the
 * text, as typing it would be.
 */

/** Where the caret goes in a block's text. Not a character a block holds. */
const caret = "\u0001"

function insertBlock(view: EditorView, text: string): boolean {
  const { state } = view
  if (state.readOnly) return false
  const line = state.doc.lineAt(state.selection.main.head)
  const body = text.replace(caret, "").replace(/\n/g, state.lineBreak)
  const filled = line.text.trim() !== ""
  const before = filled ? state.lineBreak + state.lineBreak : ""
  const from = filled ? line.to : line.from
  view.dispatch({
    changes: { from, to: line.to, insert: before + body },
    // Counted in positions, where a line break is one however it is written.
    selection: EditorSelection.cursor(from + (filled ? 2 : 0) + text.indexOf(caret)),
    scrollIntoView: true,
    userEvent: "input",
  })
  return true
}

export const insertTable = (view: EditorView) => insertBlock(view, `| ${caret} |  |\n| --- | --- |\n|  |  |`)
export const insertCallout = (view: EditorView) => insertBlock(view, `> [!NOTE] ${caret}\n> `)
export const insertCodeBlock = (view: EditorView) => insertBlock(view, `\`\`\`${caret}\n\n\`\`\``)
export const insertMathBlock = (view: EditorView) => insertBlock(view, `$$\n${caret}\n$$`)
export const insertRule = (view: EditorView) => insertBlock(view, `---\n${caret}`)
