import type { EditorView, ViewUpdate } from "@codemirror/view"

/**
 * A drawing made of "┌─┐" wider than the pane is scrolled, as wrapping it takes
 * it apart. The editor knows no box around several lines, so each line scrolls,
 * the lines of a drawing together, with one bar under the last. Nothing but
 * where they stand changes: heights, and what is typed, are as in any code.
 * Loaded with the first drawing (drawings.ts).
 */

const lineClass = "cm-md-drawing"

/** The lines of the drawing this one is in, as far as they are drawn. */
function drawingAround(line: Element): Element[] {
  let first = line
  const goesOn = (before: Element | null) => before?.classList.contains(lineClass) && !before.classList.contains(`${lineClass}-end`)
  while (goesOn(first.previousElementSibling)) first = first.previousElementSibling!
  const lines = [first]
  while (goesOn(lines.at(-1)!) && lines.at(-1)!.nextElementSibling?.classList.contains(lineClass)) lines.push(lines.at(-1)!.nextElementSibling!)
  return lines
}

export class DrawingScroll {
  /** Where each line was put from here, to know its scroll event as an echo. */
  private put = new WeakMap<Element, number>()
  private redrawing = 0

  constructor(readonly view: EditorView) {
    // A scroll event does not bubble.
    view.contentDOM.addEventListener("scroll", this.follow, { capture: true, passive: true })
  }

  destroy() {
    cancelAnimationFrame(this.redrawing)
    this.view.contentDOM.removeEventListener("scroll", this.follow, { capture: true })
  }

  private follow = ({ target }: Event) => {
    if (!(target instanceof Element) || !target.classList.contains(lineClass) || this.put.get(target) === target.scrollLeft) return
    this.scroll(drawingAround(target), target.scrollLeft)
  }

  private scroll(lines: readonly Element[], left: number) {
    for (const line of lines) {
      if (line.scrollLeft !== left) line.scrollLeft = left
      this.put.set(line, line.scrollLeft)
    }
    const caret = this.lineAt()
    if (caret && lines.includes(caret)) this.redrawCaret()
  }

  /** The caret is drawn over the text, and is drawn again only for a selection.
      Not in the middle of a syllable, which a selection would end. */
  private redrawCaret() {
    cancelAnimationFrame(this.redrawing)
    this.redrawing = requestAnimationFrame(() => {
      const { view } = this
      if (view.composing || view.compositionStarted) return
      view.dispatch({ selection: view.state.selection })
      this.hideCaretAway()
    })
  }

  /** Scrolled out of the pane with its line, it would stand in the margin. */
  private hideCaretAway() {
    const line = this.lineAt()?.getBoundingClientRect()
    const at = line && this.view.coordsAtPos(this.view.state.selection.main.head)
    this.view.scrollDOM.classList.toggle("cm-caret-away", !!at && (at.left < line.left || at.right > line.right))
  }

  private lineAt(pos = this.view.state.selection.main.head): Element | null {
    const { node } = this.view.domAtPos(pos)
    return (node instanceof Element ? node : node.parentElement)?.closest(`.${lineClass}`) ?? null
  }

  /** What is selected begins where its text is, which may be scrolled out into
      the margin. */
  private keepSelection() {
    const { scrollDOM, state } = this.view
    const { main, ranges } = state.selection
    const first = main.empty || ranges.length > 1 ? null : this.lineAt(main.from)
    const last = first && this.lineAt(main.to)
    const inside = !!last && drawingAround(first).includes(last)
    scrollDOM.classList.toggle("cm-in-drawing", inside)
    if (!inside) return
    const [line, pane] = [last.getBoundingClientRect(), scrollDOM.getBoundingClientRect()]
    scrollDOM.style.setProperty("--drawing-left", `${(line.left - pane.left) / this.view.scaleX}px`)
    scrollDOM.style.setProperty("--drawing-right", `${(pane.left - line.right) / this.view.scaleX + scrollDOM.clientWidth}px`)
  }

  /** Once the lines are drawn: the caret is brought into the pane, and a line
      new on screen to where the rest of its drawing is. */
  settle(update: ViewUpdate) {
    this.keepSelection()
    const moved = update.selectionSet && !update.startState.selection.eq(update.state.selection)
    const caret = moved || update.docChanged ? this.lineAt() : null
    const at = caret && caret.scrollWidth > caret.clientWidth && this.view.coordsAtPos(update.state.selection.main.head)
    if (at) {
      const box = caret.getBoundingClientRect()
      const past = Math.max(0, at.right + 24 - box.right) || Math.min(0, at.left - 24 - box.left)
      this.view.scrollDOM.classList.remove("cm-caret-away")
      if (past) this.scroll(drawingAround(caret), Math.max(0, caret.scrollLeft + past / this.view.scaleX))
    }
    if (moved && !caret) this.view.scrollDOM.classList.remove("cm-caret-away")
    if (!update.docChanged && !update.viewportChanged) return
    for (const last of this.view.contentDOM.querySelectorAll(`.${lineClass}`)) {
      if (last.nextElementSibling?.classList.contains(lineClass) && !last.classList.contains(`${lineClass}-end`)) continue
      const lines = drawingAround(last)
      const lefts = lines.map((line) => line.scrollLeft)
      const left = Math.max(...lefts)
      if (lefts.some((one) => one !== left)) this.scroll(lines, left)
    }
  }
}
