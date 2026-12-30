import { type EditorState, Facet, type Range, StateEffect, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, WidgetType } from "@codemirror/view"

import { FenceTracker, mayMoveBlocks } from "@/editor/fences"
import { caretChanged, isTouched } from "@/editor/placed-caret"
import { atRest, isFlying, scrollRest } from "@/editor/scroll-rest"
import { prefersMoreContrast } from "@/lib/theme"
import { t } from "@/lib/i18n"

/**
 * A fenced block written as ```mermaid drawn as its diagram, as Obsidian
 * draws one, while the caret is outside it; with the caret in it, its text.
 * Mermaid is large, so it loads the first time a document holds a diagram.
 * It is drawn in the app's own colours, and again when they change. One written
 * anew keeps the last drawing until the next is ready, and one that cannot be
 * drawn says why in its place - after a moment, since a file being written
 * holds half a diagram every now and then. Only drawn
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

type Mermaid = [typeof import("mermaid").default, typeof import("@/editor/mermaid-look")]
let mermaid: Promise<Mermaid> | null = null
let renders = 0
/** One after the other: Mermaid has one set of colours for all, and a kind of
    diagram it has yet to load would be drawn in those of the next. */
let turn: Promise<unknown> = Promise.resolve()
/** For a copy that is printed: paper is light whatever the theme is. */
export const onPaper = Facet.define<boolean, boolean>({ combine: (values) => values.includes(true) })
const themed = StateEffect.define<string>()
const paper = "light"
/** What decides the colours of a diagram on screen, as something to compare. */
function screenLook(): string {
  const { classList } = document.documentElement
  return [classList.contains("dark") ? "dark" : "light", classList.contains("comfort-soft") && "soft", prefersMoreContrast() && "contrast"].filter(Boolean).join(" ")
}

/** Diagrams drawn, by their code and colours: drawing one takes most of a frame,
    and coming back to a tab or scrolling past would do it again. A few
    documents' worth, the one longest out of use going first. */
const finished = new Map<string, { id: string, svg: string }>()
const finishedLimit = 100
const keyOf = (code: string, look: string, view: EditorView) => `${view.state.facet(onPaper) ? "paper" : look}\n${code}`
/** Drawn to fit the pane, whose width is not known before it is in it. */
const fitsThePane = /^\s*gantt\b/m

function keep(key: string, drawing: { id: string, svg: string }) {
  // Measured with another font, it would stay so.
  if (document.fonts?.status === "loading") return
  finished.delete(key)
  finished.set(key, drawing)
  if (finished.size > finishedLimit) finished.delete(finished.keys().next().value!)
}

/** How long one that cannot be drawn is given to be finished. */
const patience = 1500

/** Draws the code into the frame, which keeps what it holds until then. */
function draw(frame: HTMLElement, code: string, look: string, view: EditorView) {
  renders += 1
  const id = `mdwn-diagram-${renders}`
  // A frame drawn again before the last drawing arrived shows only the newest.
  frame.dataset.drawing = id
  const isNewest = () => frame.dataset.drawing === id
  const key = keyOf(code, look, view)
  const before = finished.get(key)
  if (before) {
    keep(key, before)
    frame.className = "cm-md-diagram"
    // What is in it is found by names in the page, which another may have.
    frame.innerHTML = before.svg.replaceAll(before.id, id)
    if (!fitsThePane.test(code)) return
  }
  if (!before && isFlying(view)) {
    // The frame may be of one that has left the screen, and hold its drawing.
    frame.className = "cm-md-diagram"
    frame.textContent = code
    atRest(view, () => {
      const wanted = isNewest() && frame.isConnected
      if (wanted) draw(frame, code, look, view)
      return wanted
    })
    return
  }
  if (view.state.facet(onPaper)) {
    forPaper.push({ frame, fits: fitsThePane.test(code), isNewest, start: () => render(frame, code, look, view, id) })
    return
  }
  void render(frame, code, look, view, id)
}

interface ForPaper { frame: HTMLElement, fits: boolean, isNewest: () => boolean, start: () => Promise<void> }
let forPaper: ForPaper[] = []

/** Draws the diagrams of a copy to be printed, the window having its turn after
    each. Mermaid measures them in the page, which then lays out all that is in
    it: the copy is kept out of that, for as long as none is drawn to its width. */
export async function drawDiagramsOnPaper(paper: HTMLElement) {
  const waiting = forPaper.filter(({ frame, isNewest }) => paper.contains(frame) && isNewest())
  forPaper = []
  try {
    for (const fitting of [false, true]) {
      paper.style.display = fitting ? "" : "none"
      for (const { fits, start } of waiting) {
        if (fits !== fitting) continue
        await start()
        await new Promise((resolve) => setTimeout(resolve))
      }
    }
  } finally {
    paper.style.display = ""
  }
}

function render(frame: HTMLElement, code: string, look: string, view: EditorView, id: string): Promise<void> {
  const isNewest = () => frame.dataset.drawing === id
  mermaid ??= Promise.all([import("mermaid"), import("@/editor/mermaid-look")]).then(([{ default: module }, look]) => [module, look])
  const drawn = turn.then(() => mermaid!).then(async ([module, { diagramLook, thinOutDates }]) => {
    module.initialize({ startOnLoad: false, securityLevel: "strict", ...diagramLook(view.dom, frame.clientWidth, look.startsWith("dark")) })
    const { svg } = await module.render(id, code)
    keep(keyOf(code, look, view), { id, svg })
    if (!isNewest()) return
    frame.className = "cm-md-diagram"
    frame.innerHTML = svg
    thinOutDates(frame)
  })
  turn = drawn.catch(() => undefined)
  return drawn
    .catch(async (error: unknown) => {
      // Mermaid leaves its failed attempt in the page.
      document.getElementById(`d${id}`)?.remove()
      if (!view.state.facet(onPaper)) await new Promise((resolve) => setTimeout(resolve, patience))
      if (isNewest()) {
        frame.className = "cm-md-diagram cm-md-diagram-error"
        frame.textContent = t("The diagram could not be drawn: {why}", { why: error instanceof Error ? error.message : String(error) })
      }
    })
    .finally(() => view.requestMeasure())
}

class Diagram extends WidgetType {
  constructor(readonly code: string, readonly look: string) { super() }
  eq(other: Diagram) { return other.code === this.code && other.look === this.look }
  toDOM(view: EditorView) {
    const frame = document.createElement("div")
    frame.className = "cm-md-diagram"
    frame.textContent = this.code
    draw(frame, this.code, this.look, view)
    return frame
  }
  /** In the other theme, or changed, it is drawn over the one on screen: going
      back to its text in between made the page jump. */
  updateDOM(frame: HTMLElement, view: EditorView) {
    draw(frame, this.code, this.look, view)
    return true
  }
  ignoreEvent() { return false }
}

/** The diagrams, and the colours they are in: kept, as looking those up makes
    the page lay itself out, which typing cannot wait for. */
interface Drawn { look: string, set: DecorationSet }

function drawn(state: EditorState, look: string): Drawn {
  const found: Range<Decoration>[] = []
  for (const block of state.field(diagrams)) {
    if (!isTouched(state, block.from, block.to)) found.push(Decoration.replace({ widget: new Diagram(block.code, look), block: true }).range(block.from, block.to))
  }
  return { look, set: Decoration.set(found) }
}

const decorations = StateField.define<Drawn>({
  create: (state) => drawn(state, state.facet(onPaper) || typeof document === "undefined" ? paper : screenLook()),
  update(value, tr) {
    const look = tr.effects.find((effect) => effect.is(themed))?.value ?? value.look
    return tr.docChanged || caretChanged(tr) || look !== value.look ? drawn(tr.state, look) : value
  },
  provide: (field) => EditorView.decorations.from(field, ({ set }) => set),
})

/** The theme is a class on the page's root, and more contrast a setting of the
    system's, which nothing in the editor's own state follows. */
const themeWatch = ViewPlugin.define((view) => {
  const follow = () => {
    const look = screenLook()
    if (!view.state.facet(onPaper) && look !== view.state.field(decorations).look) view.dispatch({ effects: themed.of(look) })
  }
  // A document kept while another was in front may be in the theme of then.
  const arriving = setTimeout(follow)
  const observer = new MutationObserver(follow)
  observer.observe(document.documentElement, { attributeFilter: ["class"] })
  const contrast = window.matchMedia?.("(prefers-contrast: more)")
  contrast?.addEventListener("change", follow)
  return { destroy: () => { clearTimeout(arriving); observer.disconnect(); contrast?.removeEventListener("change", follow) } }
})

export const liveDiagrams = [scrollRest, diagrams, decorations, themeWatch]
