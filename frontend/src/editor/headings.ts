import { ensureSyntaxTree, syntaxTree } from "@codemirror/language"
import type { ChangeSpec, EditorState, Line, StateCommand } from "@codemirror/state"
import type { SyntaxNode, Tree } from "@lezer/common"

import { frontMatterEnd } from "@/editor/front-matter"
import { withoutTrailingBreak } from "@/editor/selected-lines"

/**
 * The selected lines made headings of a level, or body text again at level 0.
 * Asked for the level they all have, they go back to body text, as bold does.
 *
 * The hashes go behind a quote's marks and a list's, which stay: "> - # Title"
 * is a heading in an item in a quote. A title underlined with "===" or "---" is
 * written with hashes, its lines as one. Left as they are: a task, whose box
 * has no meaning in a heading, and code, tables, rules, HTML and front matter,
 * where a hash is text or breaks what is there.
 */

/** What a line has before its text, and the hashes that make it a heading. */
const opening = /^((?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)))*[ \t]*)(?:(#{1,6})(?:[ \t]+|$))?/
const closing = /[ \t]+#+[ \t]*$/
const untouched = new Set(["FencedCode", "CodeBlock", "Table", "HorizontalRule", "HTMLBlock", "CommentBlock", "ProcessingInstructionBlock", "Task"])

interface Target { level: number, change: (level: number) => ChangeSpec[] }

export const setHeading = (level: number): StateCommand => ({ state, dispatch }) => {
  if (state.readOnly) return false
  const targets = targetsIn(state)
  const wanted = targets.every((target) => target.level === level) ? 0 : level
  const changes = state.changes(targets.filter((target) => target.level !== wanted).flatMap((target) => target.change(wanted)))
  dispatch(state.update({
    changes,
    // Mapped forward, so a caret sitting where the hashes go ends up after them.
    selection: state.selection.map(changes, 1),
    scrollIntoView: true,
    userEvent: "input.format",
  }))
  return true
}

function targetsIn(state: EditorState): Target[] {
  const targets: Target[] = []
  const matter = frontMatterEnd(state)
  // As far as the selection reaches, or a "#" in code further down than has
  // been read yet would be taken for a heading.
  const tree = ensureSyntaxTree(state, state.selection.ranges[state.selection.ranges.length - 1].to, 1000) ?? syntaxTree(state)
  let done = 0
  for (const selected of state.selection.ranges) {
    const range = withoutTrailingBreak(state, selected)
    const last = state.doc.lineAt(range.to).number
    const first = state.doc.lineAt(range.from).number
    for (let number = Math.max(first, done + 1); number <= last; number += 1) {
      done = number
      const line = state.doc.line(number)
      const lead = opening.exec(line.text)![1].length
      // A blank line among others is a gap; alone, it is where a heading starts.
      if (line.from <= matter || (first !== last && !line.text.slice(lead).trim())) continue
      const node = blockAt(tree, line, lead)
      if (node === "untouched") continue
      if (!node) {
        targets.push(hashed(line))
        continue
      }
      targets.push(underlined(state, node))
      done = number = state.doc.lineAt(node.to).number
    }
  }
  return targets
}

/** The underlined heading a line is in, or that it is in something to leave. */
function blockAt(tree: Tree, line: Line, lead: number): SyntaxNode | "untouched" | null {
  for (let node: SyntaxNode | null = tree.resolveInner(line.from + lead, 1); node; node = node.parent) {
    if (node.name.startsWith("SetextHeading")) return node
    if (untouched.has(node.name)) return "untouched"
  }
  return null
}

function hashed(line: Line): Target {
  const [, lead, hashes = ""] = opening.exec(line.text)!
  const from = line.from + lead.length
  const spaces = /^[ \t]*/.exec(line.text.slice(lead.length + hashes.length))![0].length
  const close = hashes ? closing.exec(line.text.slice(lead.length + hashes.length)) : null
  return {
    level: hashes.length,
    change: (level) => {
      if (!hashes) return [{ from, insert: `${"#".repeat(level)} ` }]
      const end = close ? [{ from: line.to - close[0].length, to: line.to, insert: level ? ` ${"#".repeat(level)}` : "" }] : []
      if (level) return [{ from, to: from + hashes.length, insert: "#".repeat(level) }, ...end]
      const start = from + hashes.length + spaces
      // "# #" is an empty heading: its closing hash follows with nothing between.
      if (close && line.to - close[0].length < start) return [{ from, to: line.to }]
      return [{ from, to: start }, ...end]
    },
  }
}

function underlined(state: EditorState, node: SyntaxNode): Target {
  const under = state.doc.lineAt(node.to)
  const lines: Line[] = []
  for (let number = state.doc.lineAt(node.from).number; number < under.number; number += 1) lines.push(state.doc.line(number))
  const removed = { from: lines[lines.length - 1].to, to: under.to }
  return {
    level: node.name === "SetextHeading1" ? 1 : 2,
    change: (level) => (level ? [
      { from: node.from, insert: `${"#".repeat(level)} ` },
      ...lines.slice(1).map((line, i) => ({ from: lines[i].to, to: line.from + opening.exec(line.text)![1].length, insert: " " })),
      removed,
    ] : [removed]),
  }
}
