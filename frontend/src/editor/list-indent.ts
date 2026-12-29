import { syntaxTree } from "@codemirror/language"
import { ChangeSet, type ChangeSpec, type EditorState, type Line } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"
import type { EditorView } from "@codemirror/view"

import { onceRead, readThrough } from "@/editor/read-through"

/**
 * Tab and Shift-Tab on a list item move the item and everything nested under
 * it, as Obsidian does. Indenting the caret's line alone left its sub-items
 * behind, which turned them into the children of a different item.
 *
 * The step is what Markdown needs for the item to nest: under the text of the
 * item above it, which is two columns after "- " but three after "1. ". A
 * fixed two spaces under a numbered item made no child at all. Numbered lists
 * the item leaves and joins are numbered again in order afterwards.
 *
 * Inside a quote the columns are counted, and the spaces put, behind its marks.
 *
 * Only when every caret is on a list item's own line; anything else falls
 * through to the ordinary indent.
 */

function itemOnLine(state: EditorState, pos: number): SyntaxNode | null {
  const line = state.doc.lineAt(pos)
  const start = line.from + /^[\s>]*/.exec(line.text)![0].length
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(start, 1); node; node = node.parent) {
    if (node.name !== "ListItem") continue
    return state.doc.lineAt(node.from).number === line.number ? node : null
  }
  return null
}

/** How much of a line is the marks of the quotes the item is in. */
function quoteLead(state: EditorState, item: SyntaxNode, line: Line): number {
  let depth = 0
  for (let node = item.parent; node; node = node.parent) {
    if (node.name !== "Blockquote") continue
    // The line a quote opens on may have a list's mark before it.
    if (!depth && node.from > line.from && node.from <= line.to) {
      return node.from - line.from + /^> ?/.exec(state.sliceDoc(node.from, line.to))![0].length
    }
    depth += 1
  }
  return new RegExp(`^(?:[ \\t]*> ?){0,${depth}}`).exec(line.text)![0].length
}

function column(state: EditorState, item: SyntaxNode, pos = item.from): number {
  const line = state.doc.lineAt(pos)
  return pos - line.from - quoteLead(state, item, line)
}

/** Where an item's text begins: after its mark and the spaces that follow. */
function contentColumn(state: EditorState, item: SyntaxNode): number {
  const mark = item.getChild("ListMark")!
  const after = /^ */.exec(state.sliceDoc(mark.to, state.doc.lineAt(mark.to).to))![0].length
  return column(state, item, mark.to) + Math.max(1, after)
}

/** How far the item moves: in under the item above it, or out to its parent's
    column. Null when it cannot go that way. */
function step(state: EditorState, item: SyntaxNode, inward: boolean): number | null {
  const here = column(state, item)
  if (inward) {
    let above = item.prevSibling
    // Inside a quote its marks stand between the items.
    while (above && above.name !== "ListItem") above = above.prevSibling
    return above ? contentColumn(state, above) - here : null
  }
  const parent = item.parent?.parent
  return parent?.name === "ListItem" ? here - column(state, parent) : null
}

function shift(view: EditorView, inward: boolean): boolean {
  const { state } = view
  if (state.readOnly) return false
  const items: SyntaxNode[] = []
  for (const range of state.selection.ranges) {
    const item = range.empty ? itemOnLine(state, range.head) : null
    if (!item) return false
    // An item already inside another caret's item moves with it, once.
    if (!items.some((other) => other.from <= item.from && item.to <= other.to)) items.push(item)
  }
  const changes: ChangeSpec[] = []
  for (const item of items) {
    const by = step(state, item, inward)
    if (!by || by < 0) continue
    for (let number = state.doc.lineAt(item.from).number; number <= state.doc.lineAt(item.to).number; number += 1) {
      const line = state.doc.line(number)
      const lead = quoteLead(state, item, line)
      const text = line.text.slice(lead)
      const from = line.from + lead
      if (!text.trim()) continue
      // The first space after a quote's mark is the mark's own.
      const own = line.text[lead - 1] === ">" ? 1 : 0
      if (inward) changes.push({ from, insert: " ".repeat(by + own) })
      else changes.push({ from, to: from + Math.min(by, /^ */.exec(text)![0].length) })
    }
  }
  if (!changes.length) return true
  // The move and the numbering are one edit, so one undo takes back both:
  // two dispatches were two undo steps, and the first left the numbers wrong.
  const moved = state.update({ changes })
  const starts = items.map((item) => moved.changes.mapPos(item.from, 1))
  const renumber = renumbered(moved.state, [...starts, ...items.map((item) => moved.changes.mapPos(item.from, -1) - 1)], starts, inward)
  if (!renumber) return true
  view.dispatch({
    changes: moved.changes.compose(ChangeSet.of(renumber, moved.state.doc.length, moved.state.lineBreak)),
    userEvent: "input.indent",
    scrollIntoView: true,
  })
  return true
}

/** Numbers put back in order in the numbered lists around the given positions.
    A list an item was just indented into starts again at 1. Null when the lists
    could not be read. */
export function renumbered(state: EditorState, around: number[], movedStarts: number[], inward: boolean): ChangeSpec[] | null {
  const tree = readThrough(state, Math.max(0, ...around))
  if (!tree) return null
  const lists = new Map<number, SyntaxNode>()
  for (const pos of around) {
    if (pos < 0 || pos > state.doc.length) continue
    for (let node: SyntaxNode | null = tree.resolveInner(pos, 1); node; node = node.parent) {
      if (node.name === "OrderedList") lists.set(node.from, node)
    }
  }
  const changes: ChangeSpec[] = []
  for (const list of lists.values()) {
    const items = list.getChildren("ListItem")
    const marks = items.map((item) => item.getChild("ListMark")!)
    const first = marks[0] && /^(\d+)/.exec(state.sliceDoc(marks[0].from, marks[0].to))
    if (!first) continue
    const start = inward && movedStarts.some((pos) => state.doc.lineAt(pos).from === state.doc.lineAt(items[0].from).from) ? 1 : Number(first[1])
    marks.forEach((mark, index) => {
      const text = state.sliceDoc(mark.from, mark.to)
      const digits = /^\d+/.exec(text)![0]
      const wanted = String(start + index)
      if (digits !== wanted) changes.push({ from: mark.from, to: mark.from + digits.length, insert: wanted })
    })
  }
  return changes
}

export const indentListItem = onceRead((view) => shift(view, true))
export const outdentListItem = onceRead((view) => shift(view, false))
