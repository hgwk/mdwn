import { syntaxTree } from "@codemirror/language"
import type { EditorState } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"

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

/** The inline code a position is within, between its first backtick and its last. */
export function codeSpanAt(state: EditorState, pos: number): SyntaxNode | null {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === "InlineCode") return node.from < pos && pos < node.to ? node : null
  }
  return null
}

/** Whether the position is in a fenced or an indented block, where no mark formats. */
export function insideCodeBlock(state: EditorState, pos: number): boolean {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === "FencedCode" || node.name === "CodeBlock") return true
  }
  return false
}
