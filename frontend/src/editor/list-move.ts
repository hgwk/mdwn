import { syntaxTree } from "@codemirror/language"
import { EditorSelection, type ChangeSet, type ChangeSpec, type EditorState } from "@codemirror/state"
import type { EditorView, KeyBinding } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"

import { onceRead, readThrough } from "@/editor/read-through"
import { withoutTrailingBreak, type Span } from "@/editor/selected-lines"

/**
 * Alt-Up and Alt-Down move a list item with what is nested under it, past the
 * whole of the item beside it, and the numbers stay in order; Shift copies it.
 * CodeMirror's own move the caret's line alone, which gave its sub-items to
 * another item and left "2. 1. 3.".
 *
 * Past the end of its list an item goes on a line at a time, as any line does.
 * Obsidian 1.15.1 kept items inside their list, and its readers could no longer
 * carry one to the list below.
 *
 * Anything but list items falls through to CodeMirror's commands.
 */

/** The items selected, all of one list, and the lines they fill. */
interface Block extends Span { items: SyntaxNode[] }

function linesOf(state: EditorState, first: SyntaxNode, last = first): Span {
  return { from: state.doc.lineAt(first.from).from, to: state.doc.lineAt(last.to).to }
}

/** The item a line begins with. */
function itemStarting(state: EditorState, pos: number, tree = syntaxTree(state)): SyntaxNode | null {
  const line = state.doc.lineAt(pos)
  const start = line.from + /^[\s>]*/.exec(line.text)![0].length
  for (let node: SyntaxNode | null = tree.resolveInner(start, 1); node; node = node.parent) {
    if (node.name === "ListItem") return node.from === start ? node : null
  }
  return null
}

function selectedItems(state: EditorState): Block | null {
  if (state.selection.ranges.length > 1) return null
  const { from, to } = withoutTrailingBreak(state, state.selection.main)
  const first = itemStarting(state, from)
  if (!first) return null
  const items = [first]
  let last = first
  while (state.doc.lineAt(last.to).to < to) {
    const next = last.nextSibling
    if (next?.name !== "ListItem" || next.from > to) return null
    items.push(next)
    last = next
  }
  return { ...linesOf(state, first, last), items }
}

const digitsOf = (state: EditorState, item: SyntaxNode) =>
  /^\d*/.exec(state.sliceDoc(item.from, Math.min(item.from + 9, item.to)))![0]

/** An item given another number. A longer or shorter one moves the column its
    text begins at, so what is nested under it moves as far. */
function renumber(state: EditorState, item: SyntaxNode, digits: string): ChangeSpec[] {
  const old = digitsOf(state, item)
  if (old === digits) return []
  const changes: ChangeSpec[] = [{ from: item.from, to: item.from + old.length, insert: digits }]
  const wider = digits.length - old.length
  if (!wider) return changes
  const first = state.doc.lineAt(item.from)
  for (let number = first.number + 1; number <= state.doc.lineAt(item.to).number; number += 1) {
    const line = state.doc.line(number)
    const spaces = /^ */.exec(line.text.slice(item.from - first.from))![0].length
    if (!spaces) continue
    const at = line.from + item.from - first.from
    changes.push(wider > 0 ? { from: at, insert: " ".repeat(wider) } : { from: at, to: at + Math.min(-wider, spaces) })
  }
  return changes
}

/** Every item of a list numbered in order from a start. */
function numberFrom(state: EditorState, list: SyntaxNode, start: number): ChangeSpec[] {
  return list.getChildren("ListItem").flatMap((item, index) => renumber(state, item, String(start + index)))
}

/** A list may write "1." before every item, which numbers it just as well. */
function counts(state: EditorState, list: SyntaxNode): boolean {
  if (list.name !== "OrderedList") return false
  const numbers = list.getChildren("ListItem").map((item) => digitsOf(state, item))
  return numbers.length < 2 || numbers.some((number) => number !== numbers[0])
}

function move(view: EditorView, up: boolean): boolean {
  const { state } = view
  const block = state.readOnly ? null : selectedItems(state)
  if (!block) return false
  const beside = up ? block.items[0].prevSibling : block.items[block.items.length - 1].nextSibling
  const swapped = beside?.name === "ListItem" && itemStarting(state, beside.from)?.from === beside.from ? beside : null
  if (!swapped && (up ? block.from === 0 : block.to === state.doc.length)) return true
  const other = swapped ? linesOf(state, swapped) : state.doc.lineAt(up ? block.from - 1 : block.to + 1)

  // Items that change places keep the numbers of the places.
  const before = swapped ? (up ? [swapped, ...block.items] : [...block.items, swapped]) : []
  const after = swapped ? (up ? [...block.items, swapped] : [swapped, ...block.items]) : []
  const numbers = state.changes(swapped
    ? after.flatMap((item, index) => renumber(state, item, digitsOf(state, before[index])))
    : up ? firstLeaves(state, block) : [])
  const numbered = state.update({ changes: numbers }).state
  const place = ({ from, to }: Span): Span => ({ from: numbers.mapPos(from, -1), to: numbers.mapPos(to, 1) })
  const moving = place(block)
  const passed = place(other)

  const { doc } = numbered
  const text = doc.slice(passed.from, passed.to)
  // What was passed is what is rewritten, so the item keeps its folds.
  const changes = up
    ? [{ from: passed.from, to: moving.from }, { from: moving.to, insert: doc.slice(passed.to, moving.from).append(text) }]
    : [{ from: moving.from, insert: text.append(doc.slice(moving.to, passed.from)) }, { from: moving.to, to: passed.to }]
  const by = up ? passed.from - moving.from : passed.to - moving.to
  let change = numbers.compose(numbered.changes(changes))
  const { anchor, head } = state.selection.main
  let selection = EditorSelection.range(numbers.mapPos(anchor, 1) + by, numbers.mapPos(head, 1) + by)
  if (!swapped) {
    const joined = numbersWhereItIs(state, change, block, moving.from + by)
    if (!joined) return true
    change = change.compose(joined)
    selection = selection.map(joined, 1)
  }
  view.dispatch({ changes: change, selection, scrollIntoView: true, userEvent: "move.line" })
  return true
}

/** The items left behind when a list's first ones go: they begin where it did.
    Numbered before the move, since "2." after a line of text begins no list. */
function firstLeaves(state: EditorState, { items }: Block): ChangeSpec[] {
  const list = items[0].parent!
  if (items[0].prevSibling || !counts(state, list)) return []
  const rest = list.getChildren("ListItem").slice(items.length)
  const start = Number(digitsOf(state, items[0]))
  return rest.flatMap((item, index) => renumber(state, item, String(start + index)))
}

/** The numbers of the list the items are now in, or null when it could not be read. */
function numbersWhereItIs(state: EditorState, change: ChangeSet, block: Block, at: number): ChangeSet | null {
  const moved = state.update({ changes: change }).state
  const left = block.items[0].parent!
  const none = moved.changes([])
  if (left.name !== "OrderedList" || !counts(state, left)) return none
  const siblings = left.getChildren("ListItem").length > block.items.length
  const tree = readThrough(moved, at)
  if (!tree) return null
  const now = itemStarting(moved, at, tree)
  const joined = now?.parent
  if (!now || !joined || !counts(moved, joined)) return none
  const items = joined.getChildren("ListItem")
  const next = items[block.items.length]
  const first = items[0].from === now.from
  const start = !first ? digitsOf(moved, items[0]) : next ? digitsOf(moved, next) : siblings ? "1" : digitsOf(moved, now)
  return moved.changes(numberFrom(moved, joined, Number(start)))
}

function copy(view: EditorView, up: boolean): boolean {
  const { state } = view
  const block = state.readOnly ? null : selectedItems(state)
  if (!block) return false
  const { items } = block
  const list = items[0].parent!
  // Set apart as the items of this list are: a spaced one stays spaced.
  const next = items[items.length - 1].nextSibling
  const previous = items[0].prevSibling
  const gap = next ? state.doc.slice(block.to, linesOf(state, next).from)
    : previous ? state.doc.slice(linesOf(state, previous).to, block.from)
    : state.toText(state.lineBreak)
  const text = state.doc.slice(block.from, block.to)
  const copied = state.changes(up ? { from: block.to, insert: gap.append(text) } : { from: block.from, insert: text.append(gap) })
  const doubled = state.update({ changes: copied }).state
  const tree = readThrough(doubled, block.from)
  if (!tree) return true
  const whole = counts(state, list) && itemStarting(doubled, block.from, tree)?.parent
  const numbers = doubled.changes(whole ? numberFrom(doubled, whole, Number(digitsOf(state, list.firstChild!))) : [])
  view.dispatch({
    changes: copied.compose(numbers),
    selection: state.selection.map(copied, up ? -1 : 1).map(numbers, 1),
    scrollIntoView: true,
    userEvent: "input.copyline",
  })
  return true
}

/** Ahead of the default keymap, whose commands these fall through to. */
export const listMoveKeymap: readonly KeyBinding[] = [
  { key: "Alt-ArrowUp", run: onceRead((view) => move(view, true)), shift: onceRead((view) => copy(view, true)) },
  { key: "Alt-ArrowDown", run: onceRead((view) => move(view, false)), shift: onceRead((view) => copy(view, false)) },
]
