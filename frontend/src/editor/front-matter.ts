import type { EditorState, Range } from "@codemirror/state"
import { Decoration } from "@codemirror/view"

/**
 * The YAML block a document may open with - "---", its fields, "---" - which
 * is the file's own data rather than what it says. Read as Markdown it became a
 * rule and a heading; it is drawn instead as one quiet block, as Obsidian sets
 * its properties apart, and nothing inside it is drawn as anything else.
 */

/** Where the opening block ends, or -1 when the document does not open with one. */
export function frontMatterEnd(state: EditorState): number {
  if (state.doc.lines < 2 || state.doc.line(1).text.trimEnd() !== "---") return -1
  // A field block is short; one that never closes is not front matter.
  for (let number = 2; number <= Math.min(state.doc.lines, 200); number += 1) {
    const text = state.doc.line(number).text.trimEnd()
    if (text === "---" || text === "...") return state.doc.line(number).to
  }
  return -1
}

const line = Decoration.line({ class: "cm-md-frontmatter" })

/** One line decoration per line of the block. */
export function frontMatterLines(state: EditorState, end: number): Range<Decoration>[] {
  const found: Range<Decoration>[] = []
  for (let number = 1; number <= state.doc.lineAt(end).number; number += 1) found.push(line.range(state.doc.line(number).from))
  return found
}
