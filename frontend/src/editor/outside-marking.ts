import type { EditorState } from "@codemirror/state"
import { EditorView, layer, type LayerMarker, RectangleMarker, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { type OutsideChange, outsideChanges, outsideChangesField, setOutsideChanges } from "@/editor/outside-changes"
import { tellOutsideChangeCount } from "@/lib/outside-change-count"

export { outsideChanges, outsideChangesField, takeOutsideText, textBeforeOutsideChanges } from "@/editor/outside-changes"

/**
 * The marks in the margin, as VS Code and JetBrains draw them beside a changed
 * line: a bar for lines added, a hatched one for lines changed, and a wedge
 * where lines were removed. The shape says it as well as the colour.
 *
 * Drawn on a layer of their own from the height CodeMirror keeps for each line,
 * and not on the lines: a table, a picture and a diagram are blocks standing in
 * for theirs, which a line's own decoration does not reach.
 */

/** From the content's edge, whose own margin holds the fold chevron too. */
const MARGIN_LEFT = 22

type Drawn = { kind: OutsideChange["kind"]; top: number; bottom: number }

function drawnMarks(view: EditorView): Drawn[] {
  const { doc } = view.state
  const drawn: (Drawn & { block: number })[] = []
  for (const mark of outsideChanges(view.state)) {
    if (mark.to < view.viewport.from || mark.from > view.viewport.to) continue
    const [first, last] = [view.lineBlockAt(mark.from), view.lineBlockAt(mark.to)]
    // Several lines drawn as one block, or folded into one: a mark on some of
    // them is a change to that block.
    const partly = first.from < doc.lineAt(mark.from).from || last.to > doc.lineAt(mark.to).to
    const kind = partly ? "modified" : mark.kind
    const before = drawn.at(-1)
    if (partly && before?.block === first.from) {
      before.kind = "modified"
      before.bottom = Math.max(before.bottom, last.bottom)
      continue
    }
    const at = mark.above ? first.top : first.bottom
    drawn.push(kind === "deleted"
      ? { kind, top: at, bottom: at, block: -1 }
      : { kind, top: first.top, bottom: last.bottom, block: last.from })
  }
  return drawn
}

const WEDGE = 10

/** In pixels of the screen, as the heights of lines are; what is measured in
    the page's own is scaled by the window's zoom. */
function markers(view: EditorView): readonly LayerMarker[] {
  const drawn = drawnMarks(view)
  if (!drawn.length) return []
  const scroller = view.scrollDOM.getBoundingClientRect()
  const left = view.contentDOM.getBoundingClientRect().left - scroller.left
    + (view.scrollDOM.scrollLeft + MARGIN_LEFT) * view.scaleX
  const start = view.documentTop - scroller.top + view.scrollDOM.scrollTop * view.scaleY
  return drawn.map(({ kind, top, bottom }) => kind === "deleted"
    ? new RectangleMarker("cm-outside-deleted", left, start + top - WEDGE / 2 * view.scaleY, null, WEDGE * view.scaleY)
    : new RectangleMarker(`cm-outside-${kind}`, left, start + top, null, bottom - top))
}

const marksChanged = (update: ViewUpdate) => outsideChanges(update.startState) !== outsideChanges(update.state)

const theme = EditorView.theme({
  ".cm-outside-added, .cm-outside-modified": { width: "3px" },
  ".cm-outside-added": { backgroundColor: "var(--finder-green)" },
  ".cm-outside-modified": {
    backgroundImage: "repeating-linear-gradient(-45deg, var(--finder-blue) 0 3px, transparent 3px 5px)",
  },
  ".cm-outside-deleted": {
    width: "7px", backgroundColor: "var(--finder-red)", clipPath: "polygon(0 0, 100% 50%, 0 100%)",
  },
})

/** Everything that draws and counts the marks, installed with the first ones. */
export const marking = [
  layer({
    above: true,
    class: "cm-outside-changes",
    markers,
    update: (update) => update.docChanged || update.viewportChanged || marksChanged(update),
  }),
  ViewPlugin.fromClass(class {
    constructor(readonly view: EditorView) { tellOutsideChangeCount(view, outsideChanges(view.state).length) }
    update(update: ViewUpdate) {
      if (marksChanged(update)) tellOutsideChangeCount(this.view, outsideChanges(update.state).length)
    }
    destroy() { tellOutsideChangeCount(this.view, null) }
  }),
  theme,
]

/** An editor's marks given back to it, as its tab comes to the front again. */
export const markedAsBefore = (marks: readonly OutsideChange[]) => [outsideChangesField.init(() => marks), marking]

/** To the next change after the caret, or the one before it, and round again
    from the other end. */
export function goToOutsideChange(view: EditorView, direction: 1 | -1) {
  const marks = outsideChanges(view.state)
  if (!marks.length) return
  const { head } = view.state.selection.main
  const found = direction === 1 ? marks.findIndex((mark) => mark.from > head) : marks.filter((mark) => mark.to < head).length - 1
  const index = found >= 0 ? found : direction === 1 ? 0 : marks.length - 1
  view.dispatch({
    selection: { anchor: marks[index].from },
    effects: [
      EditorView.scrollIntoView(marks[index].from, { y: "center" }),
      EditorView.announce.of(`Change ${index + 1} of ${marks.length}: ${description(marks[index], view.state)}.`),
    ],
  })
  view.focus()
}

const verbs = { added: "added", modified: "changed", deleted: "removed" }

function description(mark: OutsideChange, state: EditorState): string {
  const lines = mark.kind === "deleted" ? mark.before.length
    : state.doc.lineAt(mark.to).number - state.doc.lineAt(mark.from).number + 1
  return `${lines} line${lines === 1 ? "" : "s"} ${verbs[mark.kind]}`
}

/** The reader has seen them. What changes next is told from here on. */
export function clearOutsideChanges(view: EditorView) {
  if (outsideChanges(view.state).length) view.dispatch({ effects: setOutsideChanges.of([]) })
  view.focus()
}
