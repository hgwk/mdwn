import { syntaxTree } from "@codemirror/language"
import { type EditorState, type Range, StateField, type Transaction } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"

import { FenceTracker } from "@/editor/fences"
import { frontMatterEnd } from "@/editor/front-matter"
import { caretChanged, caretMoved, isTouched } from "@/editor/placed-caret"
import { textRedraws } from "@/editor/redraw"

/**
 * "<!-- a note -->" is for whoever edits the document and not for who reads it.
 * Off the caret's lines it steps aside for a small mark that says it is there,
 * and what it holds on hover, so nobody deletes one they never saw. With the
 * caret on any of its lines the whole of it shows.
 *
 * One on a single line is found in the syntax tree, among what is on screen.
 * One over several lines has to come from a state field, which alone may
 * replace a line break, and is found by reading lines, as math blocks are.
 */

/** The mark a comment leaves, which paper does without. */
export function commentMark(comment: string): HTMLElement {
  const mark = document.createElement("span")
  mark.className = "cm-md-comment"
  mark.textContent = "…"
  mark.title = comment.slice(4, -3).trim()
  return mark
}

class CommentMark extends WidgetType {
  constructor(readonly comment: string) { super() }
  eq(other: CommentMark) { return other.comment === this.comment }
  toDOM() { return commentMark(this.comment) }
  ignoreEvent() { return false }
}

interface Comment { from: number, to: number }

const drawn = (state: EditorState, { from, to }: Comment) =>
  Decoration.replace({ widget: new CommentMark(state.sliceDoc(from, to)) }).range(from, to)

/** Whether the caret or a selection is on a line of it. */
const touched = (state: EditorState, { from, to }: Comment) => {
  const [first, last] = [state.doc.lineAt(from).from, state.doc.lineAt(to).to]
  return isTouched(state, first, last)
}

const closed = /<!--.*?-->/g

function onOneLine(view: EditorView): DecorationSet {
  const { state } = view
  const matterEnd = frontMatterEnd(state)
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        // A block of one runs to the end of its last line, words and all.
        if (node.name !== "Comment" && node.name !== "CommentBlock") return
        for (let pos = node.from; pos <= node.to;) {
          const line = state.doc.lineAt(pos)
          for (const match of state.sliceDoc(pos, Math.min(line.to, node.to)).matchAll(closed)) {
            const comment = { from: pos + match.index, to: pos + match.index + match[0].length }
            if (comment.from > matterEnd && !touched(state, comment)) found.push(drawn(state, comment))
          }
          pos = line.to + 1
        }
      },
    })
  }
  return Decoration.set(found, true)
}

const oneLine = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = onOneLine(view) }
  update(update: ViewUpdate) {
    if (caretMoved(update) || textRedraws(update)) this.decorations = onOneLine(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })

/** What on a line is not a comment left open: one closed there, inline code,
    an escaped character. Blanked out, so what is left keeps its place. */
const settled = /\\.|(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|<!--.*?-->/g
/** Where a comment is a block of its own, which a blank line does not end. */
const blockStart = /^((?: {0,3}> ?)*) {0,3}$/
/** Lines that end the sentence a comment stands in, and the comment with it. */
const endsSentence = /^\s*$|^ {0,3}(?:#{1,6}(?:\s|$)|>|[-*+]\s|\d+[.)]\s|`{3}|~{3})/

function overLinesIn(state: EditorState): Comment[] {
  const found: Comment[] = []
  const fences = new FenceTracker()
  const matterEnd = frontMatterEnd(state)
  let open: { from: number, block: boolean, quoted: boolean } | null = null
  let pos = 0
  for (const iter = state.doc.iterLines(); !iter.next().done; pos += iter.value.length + 1) {
    const text = iter.value
    if (pos <= matterEnd) continue
    if (open && (open.block ? open.quoted && !/^ {0,3}>/.test(text) : endsSentence.test(text))) open = null
    if (open) {
      const close = text.indexOf("-->")
      if (close < 0) continue
      found.push({ from: open.from, to: pos + close + 3 })
      open = null
      continue
    }
    if (fences.step(text) !== null || !text.includes("<!--")) continue
    const at = text.replace(settled, (match) => " ".repeat(match.length)).indexOf("<!--")
    // Four spaces in is an indented code block.
    if (at < 0 || /^ {4}/.test(text)) continue
    const start = blockStart.exec(text.slice(0, at))
    open = { from: pos + at, block: start !== null, quoted: Boolean(start?.[1]) }
  }
  return found
}

const mayBound = /<!--|-->|`{3}|~{3}|^---/m

/** Whether an edit could have made or unmade one: on a line that opens or
    closes a comment or a fence, before it or after, or inside a comment. */
function mayMoveComments(tr: Transaction, comments: readonly Comment[]): boolean {
  let may = false
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    may ||= comments.some((comment) => fromA <= comment.to && toA >= comment.from)
      || mayBound.test(tr.startState.sliceDoc(tr.startState.doc.lineAt(fromA).from, tr.startState.doc.lineAt(toA).to))
      || mayBound.test(tr.state.sliceDoc(tr.state.doc.lineAt(fromB).from, tr.state.doc.lineAt(toB).to))
  })
  return may
}

const overLines = StateField.define<Comment[]>({
  create: overLinesIn,
  update(value, tr) {
    if (!tr.docChanged) return value
    if (mayMoveComments(tr, value)) return overLinesIn(tr.state)
    return value.map(({ from, to }) => ({ from: tr.changes.mapPos(from), to: tr.changes.mapPos(to) }))
  },
})

const overLinesDrawn = (state: EditorState) =>
  Decoration.set(state.field(overLines).filter((comment) => !touched(state, comment)).map((comment) => drawn(state, comment)))

const severalLines = StateField.define<DecorationSet>({
  create: overLinesDrawn,
  update: (value, tr) => (tr.docChanged || caretChanged(tr) ? overLinesDrawn(tr.state) : value),
  provide: (field) => EditorView.decorations.from(field),
})

export const liveComments = [oneLine, overLines, severalLines]
