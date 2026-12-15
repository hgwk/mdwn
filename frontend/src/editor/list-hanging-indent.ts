import { syntaxTree } from "@codemirror/language"
import { type EditorState, StateEffect, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { frontMatterEnd } from "@/editor/front-matter"

/**
 * A list item that runs past the width of the column wraps under its own text,
 * not under its bullet, as Obsidian and every word processor wrap it.
 *
 * How far in the text starts depends on what is drawn before it - a bullet, a
 * checkbox, a number, the item's own indentation - in a proportional face, so
 * it is measured rather than guessed. The indent is a line style only: nothing
 * in the document changes, and the first line of the item lands exactly where
 * it was drawn before, since padding and a negative text-indent of the same
 * width cancel on it.
 */

interface Hang { from: number, px: number }

const measured = StateEffect.define<Hang[]>()

const hangs = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    for (const effect of tr.effects) {
      if (effect.is(measured)) {
        return Decoration.set(effect.value.map(({ from, px }) => Decoration.line({
          attributes: { style: `padding-left: ${px}px; text-indent: -${px}px` },
        }).range(from)))
      }
    }
    return tr.docChanged ? set.map(tr.changes) : set
  },
  provide: (field) => EditorView.decorations.from(field),
})

/** Where each visible list item's text begins: after its mark, its box if it
    is a task, and the space that follows them. Not inside a quote, whose own
    padding the indent would fight: the quote's rule wins over the padding and
    leaves only the negative indent, which pulled the item over the bar. */
export function listTextStarts(
  state: EditorState, ranges: readonly { from: number, to: number }[],
): { line: number, text: number }[] {
  const starts: { line: number, text: number }[] = []
  const matterEnd = frontMatterEnd(state)
  for (const { from, to } of ranges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (node) => {
        if (node.name === "Blockquote") return false
        if (node.name !== "ListItem") return
        // A YAML list in the opening field block is data, not a list.
        if (node.from <= matterEnd) return false
        const mark = node.node.getChild("ListMark")
        if (!mark) return
        const task = node.node.getChild("Task")?.getChild("TaskMarker")
        const line = state.doc.lineAt(mark.from)
        starts.push({ line: line.from, text: afterSpace(state, task?.to ?? mark.to, line.to) })
      },
    })
  }
  return starts
}

function afterSpace(state: EditorState, pos: number, end: number): number {
  while (pos < end && /[ \t]/.test(state.sliceDoc(pos, pos + 1))) pos += 1
  return pos
}

function same(a: Hang[], b: Hang[]): boolean {
  return a.length === b.length && a.every((hang, i) => hang.from === b[i].from && hang.px === b[i].px)
}

const measure = ViewPlugin.fromClass(class {
  last: Hang[] = []
  constructor(view: EditorView) { this.schedule(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || update.geometryChanged || update.selectionSet) this.schedule(update.view)
  }
  schedule(view: EditorView) {
    let measuredDoc: unknown = null
    view.requestMeasure({
      key: this,
      read: (): Hang[] => {
        measuredDoc = view.state.doc
        return listTextStarts(view.state, view.visibleRanges).flatMap(({ line, text }) => {
          const lineBox = view.domAtPos(line).node
          const element = (lineBox instanceof Element ? lineBox : lineBox.parentElement)?.closest(".cm-line")
          const at = view.coordsAtPos(text, 1)
          if (!element || !at) return []
          const px = Math.round(at.left - element.getBoundingClientRect().left)
          return px > 0 ? [{ from: line, px }] : []
        })
      },
      write: (found, view) => {
        if (same(found, this.last)) return
        this.last = found
        // Not from here: the measure cycle can run inside an update, where a
        // dispatch throws. The next task is outside it.
        // Positions belong to the document measured; an edit in between makes
        // them wrong, and the edit has asked for a new measure already.
        setTimeout(() => {
          if (!view.dom.isConnected) return
          if (view.state.doc !== measuredDoc) { this.last = []; return }
          view.dispatch({ effects: measured.of(found) })
        })
      },
    })
  }
})

export const listHangingIndent = [hangs, measure]
