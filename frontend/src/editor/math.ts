import { type EditorState, type Range, StateEffect } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"

import { insideCode } from "@/editor/in-code"
import { textRedraws } from "@/editor/redraw"

/**
 * Mathematics written in TeX - "$x^2$" in a sentence, "$$...$$" on a line of
 * its own - drawn as mathematics, as Obsidian draws it. Off the caret's line
 * only; on it the TeX shows, so it can be written. The renderer, KaTeX, loads
 * the first time a document holds any, and until it has the TeX stays as text.
 *
 * A display block spread over several lines is math-blocks.ts: it needs a
 * block widget, which only a state field can place.
 */

type KaTeX = typeof import("katex").default
let katex: KaTeX | null = null
let loading: Promise<void> | null = null
/** Dispatched once KaTeX has arrived, so what was drawn as TeX is drawn again. */
export const loaded = StateEffect.define<null>()

export const katexReady = () => katex !== null

/** Editors waiting for KaTeX, each told once when it arrives. */
const waiting = new Set<EditorView>()

export function load(view: EditorView) {
  waiting.add(view)
  loading ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")])
    .then(([module]) => {
      katex = module.default
      for (const editor of waiting) if (editor.dom.isConnected) editor.dispatch({ effects: loaded.of(null) })
      waiting.clear()
    })
    // A failed load is tried again the next time a formula asks; until then
    // the TeX stays as text.
    .catch(() => { loading = null })
}

/** Settles once KaTeX has come, or failed to, for what has asked for it. */
export const mathDrawn = () => loading ?? Promise.resolve()

export class Formula extends WidgetType {
  /** Whether KaTeX was there to draw it: the same TeX drawn before it loaded
      is not the same widget, or the text would stay in place of the drawing. */
  readonly drawn = katex !== null
  constructor(readonly tex: string, readonly display: boolean) { super() }
  eq(other: Formula) { return other.tex === this.tex && other.display === this.display && other.drawn === this.drawn }
  toDOM() {
    const frame = document.createElement("span")
    frame.className = "cm-md-math"
    if (this.display) frame.className = "cm-md-math cm-md-math-display"
    if (katex) katex.render(this.tex, frame, { throwOnError: false, displayMode: this.display })
    else frame.textContent = this.tex
    return frame
  }
  ignoreEvent() { return false }
}

/** "$$...$$" filling a line, or "$...$" inside one: no space just inside the
    dollars, not a dollar escaped or doubled, and not "$5 and $6". */
const display = /^\s*\$\$(.+?)\$\$\s*$/
export const inlineMath = /(?<![\\$])\$(?=\S)([^$\n]*?[^\s\\])\$(?![\d$])/g

function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    for (let line = state.doc.lineAt(range.from).number; line <= state.doc.lineAt(range.to).number; line += 1) lines.add(line)
  }
  return lines
}

function formulas(view: EditorView): { set: DecorationSet, any: boolean } {
  const { state } = view
  const revealed = revealedLines(state)
  const found: Range<Decoration>[] = []
  let any = false
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      if (!line.text.includes("$")) continue
      const block = display.exec(line.text)
      const matches = block
        ? [{ index: line.text.indexOf("$$"), length: line.text.lastIndexOf("$$") + 2 - line.text.indexOf("$$"), tex: block[1], isDisplay: true }]
        : [...line.text.matchAll(inlineMath)].map((m) => ({ index: m.index, length: m[0].length, tex: m[1], isDisplay: false }))
      for (const match of matches) {
        const start = line.from + match.index
        // Both ends outside code: a dollar in "`$x$`" must not close one before it.
        if (insideCode(state, start) || insideCode(state, start + match.length - 1)) continue
        any = true
        if (revealed.has(line.number)) continue
        found.push(Decoration.replace({ widget: new Formula(match.tex.trim(), match.isDisplay) }).range(start, start + match.length))
      }
    }
  }
  return { set: Decoration.set(found, true), any }
}

export const liveMath = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = this.draw(view) }
  update(update: ViewUpdate) {
    const arrived = update.transactions.some((tr) => tr.effects.some((effect) => effect.is(loaded)))
    if (update.selectionSet || arrived || textRedraws(update)) this.decorations = this.draw(update.view)
  }
  draw(view: EditorView) {
    const { set, any } = formulas(view)
    if (any && !katex) load(view)
    return set
  }
}, { decorations: (plugin) => plugin.decorations })
