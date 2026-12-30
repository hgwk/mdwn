import { LanguageDescription, forceParsing } from "@codemirror/language"
import { languages } from "@codemirror/language-data"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { PrintDocument } from "../../wailsjs/go/main/App"
import { type DocumentLocation, documentLocation } from "@/editor/document-location"
import { languagesInHtmlRead } from "@/editor/languages-in-html"
import { markdownWriting } from "@/editor/markdown-writing"
import { mathDrawn } from "@/editor/math"
import { drawDiagramsOnPaper, onPaper } from "@/editor/mermaid-blocks"
import { fitTables, keepTogether } from "@/editor/print-pages"
import { readZoom } from "@/lib/zoom"
import { t } from "@/lib/i18n"

/**
 * A document printed through the system's dialog, which also saves it as a PDF.
 *
 * The editor on screen holds only what is in view, so it is not what is printed
 * and nothing about it - caret, folds, scroll - is touched. A second one draws
 * the whole document off screen and is then stopped, leaving its page as it
 * stands: the dialog may lay it out again for as long as it is open. print.css
 * shows that copy on paper and nothing else.
 */

interface Printed { content: string, title: string, location: DocumentLocation }

let busy = false

/** `onReady` is told as the system's dialog is asked for. */
export async function printDocument({ content, title, location }: Printed, onReady = () => {}): Promise<void> {
  if (busy) return
  busy = true
  const paper = document.createElement("div")
  paper.className = "mdwn-print"
  paper.inert = true
  // The window's zoom is the reader's for the screen; print.css drops it, and
  // what is measured here has to be measured without it.
  paper.style.setProperty("zoom", String(1 / readZoom()))
  document.body.append(paper)
  try {
    await drawOnto(paper, content, location)
    onReady()
    const release = leaveScreenAlone(paper)
    try { await PrintDocument(title) } finally { release() }
  } finally {
    paper.remove()
    busy = false
  }
}

async function drawOnto(paper: HTMLElement, content: string, location: DocumentLocation) {
  await fencedLanguages(content)
  // The caret's line shows its Markdown, so the caret is given one of its own
  // past the end.
  const doc = `${content}\n\n`
  const view = new EditorView({
    parent: paper,
    state: EditorState.create({
      doc,
      selection: { anchor: EditorState.create({ doc }).doc.length },
      extensions: [markdownWriting(), documentLocation.of(location), onPaper.of(true), EditorView.editable.of(false)],
    }),
  })
  try {
    drawAll(view)
    // Mathematics that has come is drawn where its TeX was, in cells too.
    await Promise.all([mathDrawn(), languagesInHtmlRead()])
    drawAll(view)
  } finally {
    // Before the diagrams: it would leave out what it finds no room for while
    // the copy is out of the page's layout.
    view.destroy()
  }
  paper.append(view.dom)
  await Promise.all([drawDiagramsOnPaper(paper), pictures(paper), document.fonts?.ready])
  fitTables(paper)
  const lines = view.contentDOM
  while (lines.lastElementChild?.matches(".cm-line") && !lines.lastElementChild.textContent && !lines.lastElementChild.querySelector("img, input")) {
    lines.lastElementChild.remove()
  }
  keepTogether(lines)
}

/** A fence's language loads when it is first met, and its code is coloured
    once it has. */
async function fencedLanguages(content: string) {
  const names = new Set([...content.matchAll(/^[ \t>]*(?:`{3,}|~{3,})[ \t]*([^\s`]+)/gm)].map((fence) => fence[1]))
  await Promise.all([...names].map((name) => LanguageDescription.matchLanguageName(languages, name)?.load().catch(() => {})))
}

/** What CodeMirror itself draws a whole document with when a page is printed.
    Only its own listener reaches it, which lets go again half a second later. */
interface Printing { viewState: { printing: boolean }, measure: () => void }

/** Keeps the editors on screen from that switch as the page is printed: they
    are not on the paper, and one with many diagrams drew them all for it. */
function leaveScreenAlone(paper: HTMLElement) {
  const states = [...document.querySelectorAll<HTMLElement>(".cm-editor")].filter((editor) => !paper.contains(editor))
    .flatMap((editor) => (EditorView.findFromDOM(editor) as unknown as Printing | null)?.viewState ?? [])
  for (const state of states) Object.defineProperty(state, "printing", { configurable: true, enumerable: true, get: () => false, set: () => {} })
  return () => {
    for (const state of states) Object.defineProperty(state, "printing", { configurable: true, enumerable: true, writable: true, value: false })
  }
}

/** Whether all of it is on the page: what CodeMirror leaves out, it leaves a gap for. */
const isWhole = (view: EditorView) =>
  view.viewport.from === 0 && view.viewport.to === view.state.doc.length && !view.contentDOM.querySelector(".cm-gap")

function drawAll(view: EditorView) {
  forceParsing(view, view.state.doc.length, 30_000)
  const printing = view as unknown as Printing
  printing.viewState.printing = true
  // The height is an estimate until it is drawn, so it can take a few rounds.
  for (let round = 0; round < 10; round += 1) {
    printing.measure()
    if (isWhole(view)) return
  }
  // Better said than printed with a part missing.
  throw new Error(t("The document could not be drawn whole, so it was not printed."))
}

/** As long as pictures are waited for: one from the web may never come. */
const patience = 5_000

async function pictures(paper: HTMLElement) {
  const arriving = [...paper.querySelectorAll("img")].filter((image) => !image.complete).map((image) =>
    new Promise((resolve) => { image.addEventListener("load", resolve); image.addEventListener("error", resolve) }))
  if (arriving.length) await Promise.race([Promise.all(arriving), new Promise((resolve) => setTimeout(resolve, patience))])
}
