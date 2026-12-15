import { type EditorState, type Range, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view"

import { FenceTracker, mayMoveBlocks } from "@/editor/fences"

/**
 * A fenced block written as ```mermaid drawn as its diagram, as Obsidian
 * draws one, while the caret is outside it; with the caret in it, its text.
 * Mermaid is large, so it loads the first time a document holds a diagram.
 * A diagram that cannot be drawn says why, in place of the drawing. Only drawn
 * over: the block's text stays exactly as written.
 */

interface DiagramBlock { from: number, to: number, code: string }

const opening = /^ {0,3}(`{3,}|~{3,})\s*mermaid\s*$/i

function diagramsIn(state: EditorState): DiagramBlock[] {
  const found: DiagramBlock[] = []
  const fences = new FenceTracker()
  let diagram: { from: number, lines: string[] } | null = null
  let pos = 0
  for (const iter = state.doc.iterLines(); !iter.next().done; pos += iter.value.length + 1) {
    const text = iter.value
    const step = fences.step(text)
    if (step === "open") diagram = opening.test(text) ? { from: pos, lines: [] } : null
    else if (step === "inside") diagram?.lines.push(text)
    else if (step === "close") {
      if (diagram) found.push({ from: diagram.from, to: pos + text.length, code: diagram.lines.join("\n") })
      diagram = null
    }
  }
  return found
}

const diagrams = StateField.define<DiagramBlock[]>({
  create: diagramsIn,
  update(value, tr) {
    if (!tr.docChanged) return value
    if (mayMoveBlocks(tr, value, /mermaid/i)) return diagramsIn(tr.state)
    return value.map((block) => ({ ...block, from: tr.changes.mapPos(block.from), to: tr.changes.mapPos(block.to, 1) }))
  },
})

type Mermaid = typeof import("mermaid").default
let mermaid: Promise<Mermaid> | null = null
let renders = 0

function loadMermaid(): Promise<Mermaid> {
  mermaid ??= import("mermaid").then(({ default: module }) => {
    const dark = document.documentElement.classList.contains("dark")
    module.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "neutral" })
    return module
  })
  return mermaid
}

class Diagram extends WidgetType {
  constructor(readonly code: string) { super() }
  eq(other: Diagram) { return other.code === this.code }
  toDOM(view: EditorView) {
    const frame = document.createElement("div")
    frame.className = "cm-md-diagram"
    frame.textContent = this.code
    renders += 1
    const id = `mdwn-diagram-${renders}`
    void loadMermaid()
      .then((module) => module.render(id, this.code))
      .then(({ svg }) => { frame.innerHTML = svg })
      .catch((error: unknown) => {
        frame.className = "cm-md-diagram cm-md-diagram-error"
        frame.textContent = `The diagram could not be drawn: ${error instanceof Error ? error.message : String(error)}`
        // Mermaid leaves its failed attempt in the page.
        document.getElementById(`d${id}`)?.remove()
      })
      .finally(() => view.requestMeasure())
    return frame
  }
  ignoreEvent() { return false }
}

function drawn(state: EditorState): DecorationSet {
  const found: Range<Decoration>[] = []
  for (const block of state.field(diagrams)) {
    const touched = state.selection.ranges.some((range) => range.from <= block.to && range.to >= block.from)
    if (!touched) found.push(Decoration.replace({ widget: new Diagram(block.code), block: true }).range(block.from, block.to))
  }
  return Decoration.set(found)
}

const decorations = StateField.define<DecorationSet>({
  create: drawn,
  update: (value, tr) => (tr.docChanged || tr.selection ? drawn(tr.state) : value),
  provide: (field) => EditorView.decorations.from(field),
})

export const liveDiagrams = [diagrams, decorations]
