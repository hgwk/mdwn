import { syntaxTree } from "@codemirror/language"
import type { EditorState } from "@codemirror/state"

const code = new Set(["FencedCode", "CodeBlock", "InlineCode", "CodeText"])

/** Whether the position is inside code - a fenced or indented block, or inline
    code - where Markdown's own marks are literal text. `side` is which way to
    look from a position between two nodes, as resolveInner reads it. */
export function insideCode(state: EditorState, pos: number, side: -1 | 1 = 1): boolean {
  for (let node = syntaxTree(state).resolveInner(pos, side); node.parent; node = node.parent) {
    if (code.has(node.name)) return true
  }
  return false
}
