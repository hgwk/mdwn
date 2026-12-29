import { type EditorState, type Range, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin } from "@codemirror/view"

import { FenceTracker, mayMoveBlocks } from "@/editor/fences"
import { Formula, katexReady, load, loaded } from "@/editor/math"

/**
 * A display formula over several lines -
 *
 *     $$
 *     \int_0^1 x^2 dx
 *     $$
 *
 * - drawn as one block of mathematics while the caret is outside it, and as
 * its TeX while the caret is in it. Found by reading lines rather than the
 * syntax tree, which does not know mathematics; skipped inside fenced code.
 * Read again only when an edit could have made or unmade one - a "$" typed or
 * removed, or an edit inside a block - so a keystroke elsewhere costs nothing.
 */

const endsMath = /^ {0,3}(?:#{1,6}[ \t]|`{3}|~{3})/

interface MathBlock { from: number, to: number, tex: string }

function blocksIn(state: EditorState): MathBlock[] {
  const found: MathBlock[] = []
  const fences = new FenceTracker()
  let open: { from: number, lines: string[] } | null = null
  // Line by line through the document's own iterator, with the position kept
  // here: asking for each line by number was most of the cost on a large file.
  let pos = 0
  for (const iter = state.doc.iterLines(); !iter.next().done; pos += iter.value.length + 1) {
    const raw = iter.value
    if (!open && fences.step(raw) !== null) continue
    const text = raw.trim()
    // Neither is TeX: the block was left open, as in a file still being written,
    // and would take in all up to the next one's dollars.
    if (open && endsMath.test(raw)) {
      open = null
      fences.step(raw)
    } else if (open) {
      if (text === "$$") {
        found.push({ from: open.from, to: pos + raw.length, tex: open.lines.join("\n") })
        open = null
      } else open.lines.push(raw)
    // Four spaces in is an indented code block, not mathematics.
    } else if (text === "$$" && !/^ {4}/.test(raw)) open = { from: pos, lines: [] }
  }
  return found
}

const blocks = StateField.define<MathBlock[]>({
  create: blocksIn,
  update(value, tr) {
    if (!tr.docChanged) return value
    if (mayMoveBlocks(tr, value, /[$#]/)) return blocksIn(tr.state)
    return value.map((block) => ({ ...block, from: tr.changes.mapPos(block.from), to: tr.changes.mapPos(block.to, 1) }))
  },
})

function drawn(state: EditorState): DecorationSet {
  const found: Range<Decoration>[] = []
  for (const block of state.field(blocks)) {
    const touched = state.selection.ranges.some((range) => range.from <= block.to && range.to >= block.from)
    if (!touched) found.push(Decoration.replace({ widget: new Formula(block.tex, true), block: true }).range(block.from, block.to))
  }
  return Decoration.set(found)
}

const decorations = StateField.define<DecorationSet>({
  create: drawn,
  update(value, tr) {
    const arrived = tr.effects.some((effect) => effect.is(loaded))
    if (tr.docChanged || tr.selection || arrived) return drawn(tr.state)
    return value
  },
  provide: (field) => EditorView.decorations.from(field),
})

/** Asks for KaTeX when the document holds a block and it has not come yet. */
const loader = ViewPlugin.define((view) => {
  const check = () => { if (!katexReady() && view.state.field(blocks).length) load(view) }
  check()
  return { update: check }
})

export const liveMathBlocks = [blocks, decorations, loader]
