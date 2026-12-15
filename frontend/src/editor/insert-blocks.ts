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
  const written = text.replace(/\n/g, state.lineBreak)
  const body = written.replace(caret, "")
  const filled = line.text.trim() !== ""
  const before = filled ? state.lineBreak + state.lineBreak : ""
  const from = filled ? line.to : line.from
  view.dispatch({
    changes: { from, to: line.to, insert: before + body },
    selection: EditorSelection.cursor(from + before.length + written.indexOf(caret)),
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
