import { foldedRanges, syntaxTree } from "@codemirror/language"
import { type EditorState, type Range, StateField, Transaction } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view"

import { type Disclosure, disclosures, isFolded } from "@/editor/details-fold"
import { type DocumentLocation, documentLocation } from "@/editor/document-location"
import { mayMoveBlocks } from "@/editor/fences"
import { foldChevron } from "@/editor/heading-fold"
import { attributesOf, htmlLink, htmlPicture, linkAttributes } from "@/editor/html-tags"
import { htmlMarks } from "@/editor/inline-html"
import { keepKoreanWords } from "@/editor/korean-lines"
import { textStart } from "@/editor/leading-mark"
import { ownHeight } from "@/editor/own-height"

/**
 * A block of HTML - the centred title and badges a README opens with, a table,
 * a disclosure's name - drawn as what it says while the caret is outside it,
 * and as its text while the caret is in it.
 *
 * It is never given to the page. The block is parsed into a document of its
 * own, where nothing runs or loads, and what is drawn is built again from the
 * tags below with none of their attributes but where a link or a picture
 * points, a picture's size and a block's alignment. One holding any other tag -
 * a script, a form, the tags an agent's instructions are written in - is not
 * drawn at all: those are there to be read.
 */

const headings: Record<string, string | undefined> = {
  h1: "cm-md-heading cm-md-heading-1", h2: "cm-md-heading cm-md-heading-2", h3: "cm-md-heading cm-md-heading-3",
  h4: "cm-md-heading cm-md-heading-3", h5: "cm-md-heading cm-md-heading-3", h6: "cm-md-heading cm-md-heading-3",
}
/** Drawn as themselves, for the layout they bring. */
const kept = new Set(["table", "thead", "tbody", "tfoot", "tr", "th", "td", "ul", "ol", "li", "br", "hr", "pre"])
const boxes = new Set(["div", "p", "center", "details", "summary", "blockquote"])
const known = new Set([...Object.keys(headings), ...kept, ...boxes, ...Object.keys(htmlMarks), "a", "img", "picture", "source", "span"])

export const isDrawable = (html: string) =>
  !/<[!?](?!--)/.test(html) && [...html.matchAll(/<\/?([a-z][\w:-]*)/gi)].every(([, name]) => known.has(name.toLowerCase()))
/** Whether there is anything in it but tags. */
const saysSomething = (html: string) => /<(?:img|hr)\b/i.test(html) || html.replace(/<!--[\s\S]*?-->|<[^>]*>/g, "").trim() !== ""

interface HtmlBlock { from: number, to: number, start: number, html: string, drawn: boolean, details: boolean }

function drawnElement(element: Element, location: DocumentLocation | null): HTMLElement | null {
  const name = element.localName
  // What a <picture> offers instead is for a page's own theme and width.
  if (name === "source") return null
  if (name === "img") return htmlPicture(attributesOf(element.outerHTML), location)
  const drawn = document.createElement(kept.has(name) ? name : boxes.has(name) || headings[name] ? "div" : "span")
  drawn.className = headings[name] ?? htmlMarks[name]?.spec.class ?? ""
  if (name === "table") drawn.className = "cm-md-table"
  if (name === "summary") {
    drawn.className = "cm-md-html-summary"
    drawn.dataset.details = element.parentElement?.dataset.details ?? ""
  }
  const link = name === "a" && htmlLink({ href: element.getAttribute("href") ?? "", title: element.getAttribute("title") ?? "" })
  if (link) {
    drawn.className = "cm-md-link"
    for (const [attribute, value] of Object.entries(linkAttributes(link))) drawn.setAttribute(attribute, value)
  }
  const align = name === "center" ? "center" : element.getAttribute("align")?.toLowerCase()
  if (align === "center" || align === "right") drawn.style.textAlign = align
  append(drawn, element, location)
  return drawn
}

function append(into: HTMLElement, from: Element, location: DocumentLocation | null) {
  for (const child of from.childNodes) {
    if (child instanceof Text) into.append(child.data)
    else if (child.nodeType === Node.ELEMENT_NODE) into.append(drawnElement(child as Element, location) ?? "")
  }
}

/** A disclosure in a drawn block that folds: where it begins, from the block's start. */
interface DrawnDetails { offset: number, folded: boolean }

class DrawnHtml extends WidgetType {
  constructor(readonly html: string, readonly location: DocumentLocation | null, readonly details: (DrawnDetails | null)[]) { super() }
  eq(other: DrawnHtml) {
    return other.html === this.html && other.location === this.location && JSON.stringify(other.details) === JSON.stringify(this.details)
  }
  toDOM(view: EditorView) {
    const block = document.createElement("div")
    block.className = "cm-md-html"
    const { body } = new DOMParser().parseFromString(this.html, "text/html")
    body.querySelectorAll<HTMLElement>("details").forEach((element, index) => { element.dataset.details = String(index) })
    append(block, body, this.location)
    keepKoreanWords(block)
    this.details.forEach((each, index) => {
      if (each) block.querySelector(`[data-details="${index}"]`)?.prepend(foldChevron(view, each.folded, () => view.posAtDOM(block) + each.offset))
    })
    // Pressing it is asking to edit it, as with a table, but for a link.
    block.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || event.defaultPrevented || onLink(event)) return
      event.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(block) }, userEvent: "select.pointer" })
      view.focus()
    })
    return block
  }
  ignoreEvent(event: Event) { return !onLink(event) }
}

const onLink = (event: Event) => event.target instanceof Element && event.target.closest(".cm-md-link") !== null

function blocksIn(state: EditorState): HtmlBlock[] {
  const found: HtmlBlock[] = []
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name === "Document") return true
      if (node.name !== "HTMLBlock") return false
      const html = state.sliceDoc(node.from, node.to)
      if (isDrawable(html)) found.push({ from: state.doc.lineAt(node.from).from, to: state.doc.lineAt(node.to).to, start: node.from, html, drawn: saysSomething(html), details: /<details\b/i.test(html) })
      return false
    },
  })
  return found
}

/** Whether an edit could have made one, ended one or changed where it ends,
    which the line after it decides. Looking for them on every key typed was
    3ms of each in a document of a megabyte. */
function mayMoveHtml(tr: Transaction, blocks: readonly HtmlBlock[]): boolean {
  let may = mayMoveBlocks(tr, blocks.map(({ from, to }) => ({ from: from - 1, to: to + 1 })), /</)
  tr.changes.iterChangedRanges((_fromA, _toA, from, to) => {
    may ||= tr.state.sliceDoc(tr.state.doc.lineAt(from).from, tr.state.doc.lineAt(to).to).includes("<")
  })
  return may
}

const blocks = StateField.define<HtmlBlock[]>({
  create: blocksIn,
  update(value, tr) {
    if (tr.docChanged ? mayMoveHtml(tr, value) : syntaxTree(tr.state) !== syntaxTree(tr.startState)) return blocksIn(tr.state)
    return tr.docChanged ? value.map((block) => ({ ...block, from: tr.changes.mapPos(block.from), to: tr.changes.mapPos(block.to), start: tr.changes.mapPos(block.start) })) : value
  },
})

/** Tags with nothing between them, as around Markdown: left to be seen, quietly. */
const onlyTags = Decoration.line({ class: "cm-md-html-tags" })

/** What shows of a block: all of it but what is folded away, which can reach
    past the block, to where the disclosure in it ends. */
function shown(state: EditorState, block: HtmlBlock, begins: Map<number, Disclosure>) {
  let html = "", { to } = block, pos = block.start
  const details: (DrawnDetails | null)[] = []
  for (const tag of block.html.matchAll(/<!--[\s\S]*?-->|<details\b/gi)) {
    const at = block.start + tag.index
    if (at < pos || tag[0].startsWith("<!")) continue
    const line = begins.get(state.doc.lineAt(at).from)
    const found = line && at < line.from ? line : undefined
    const folded = found !== undefined && isFolded(state, found)
    details.push(found ? { offset: found.at - block.from, folded } : null)
    if (!folded) continue
    html += `${state.sliceDoc(pos, found.from)}</details>`
    pos = found.to
    to = Math.max(to, found.to)
  }
  return { html: html + block.html.slice(pos - block.start), to, details }
}

/** Whether the reader has yet to do anything in the document. It opens with its
    caret at the top, which nobody put there: a README opens on its title, not
    on the HTML the title is written in. */
const untouched = StateField.define<boolean>({
  create: (state) => state.selection.main.empty && state.selection.main.head <= textStart(state),
  update: (value, tr) => value && tr.newSelection.main.empty && tr.newSelection.main.head <= textStart(tr.state)
    && tr.annotation(Transaction.userEvent) === undefined,
})

function drawn(state: EditorState): DecorationSet {
  const found: Range<Decoration>[] = []
  const caretIsPlaced = !state.field(untouched)
  let hiddenTo = -1
  const begins = new Map(disclosures(state).map((each) => [each.at, each]))
  for (const block of state.field(blocks)) {
    if (block.from <= hiddenTo) continue
    const { html, to, details } = block.drawn && block.details ? shown(state, block, begins) : { html: block.html, to: block.to, details: [] }
    if (caretIsPlaced && state.selection.ranges.some((range) => range.from <= to && range.to >= block.from)) continue
    if (block.drawn) {
      hiddenTo = to
      found.push(Decoration.replace({ widget: new DrawnHtml(html, state.facet(documentLocation), details), block: true }).range(block.from, to))
    } else {
      for (let pos = block.from; pos <= block.to;) {
        const line = state.doc.lineAt(pos)
        found.push(onlyTags.range(pos))
        if (line.to > pos) found.push(ownHeight.range(pos, line.to))
        pos = line.to + 1
      }
    }
  }
  return Decoration.set(found)
}

const decorations = StateField.define<DecorationSet>({
  create: drawn,
  // A tab coming back to the front starts from a state without the field.
  update: (value, tr) => (tr.docChanged || tr.selection || tr.state.field(blocks) !== tr.startState.field(blocks, false)
    || tr.state.field(untouched) !== tr.startState.field(untouched, false)
    || foldedRanges(tr.state) !== foldedRanges(tr.startState) ? drawn(tr.state) : value),
  provide: (field) => EditorView.decorations.from(field),
})

export const liveHtmlBlocks = [blocks, untouched, decorations]
