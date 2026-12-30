import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, EditorView, WidgetType } from "@codemirror/view"
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common"

import { codeLines } from "@/editor/code-lines"
import { type DocumentLocation, documentLocation, imageSource } from "@/editor/document-location"
import { linkTarget, referencesOf } from "@/editor/link-references"
import { wordsOf } from "@/editor/plain-text"
import { t } from "@/lib/i18n"

/** The blocks of a document drawn as what they are - a rule as a rule, a quote
    with its bar, a list with its bullets, code on its own ground, a picture as
    the picture - on every line but the ones being written. Like the rest of the
    live preview, only drawn over: the text underneath is the reader's. */

class Rule extends WidgetType {
  eq() { return true }
  toDOM() {
    const rule = document.createElement("span")
    rule.className = "cm-md-rule"
    rule.setAttribute("aria-hidden", "true")
    return rule
  }
}

class Bullet extends WidgetType {
  eq() { return true }
  toDOM() {
    const bullet = document.createElement("span")
    bullet.className = "cm-md-bullet"
    bullet.textContent = "•"
    return bullet
  }
}

class Picture extends WidgetType {
  constructor(readonly src: string | null, readonly alt: string) { super() }
  eq(other: Picture) { return other.src === this.src && other.alt === this.alt }
  toDOM() {
    // A frame of its own, so a picture that fails to load is swapped inside it:
    // the widget's own element is the one CodeMirror keeps track of.
    const frame = document.createElement("span")
    frame.className = "cm-md-picture"
    // "alt|300" or "alt|300x200" sizes the picture, as Obsidian writes it;
    // the number is not part of what the picture is described as.
    const sized = /^(.*?)\|(\d+)(?:x(\d+))?$/.exec(this.alt)
    const alt = sized ? sized[1].trim() : this.alt
    if (!this.src) {
      frame.append(missingPicture(alt))
      return frame
    }
    const image = document.createElement("img")
    image.className = "cm-md-image"
    image.src = this.src
    image.alt = alt
    if (sized) {
      image.style.width = `${sized[2]}px`
      if (sized[3]) image.style.height = `${sized[3]}px`
    }
    image.addEventListener("error", () => image.replaceWith(missingPicture(alt)), { once: true })
    // It has no height until it arrives, and CodeMirror does not see it grow.
    image.addEventListener("load", () => {
      const content = frame.closest<HTMLElement>(".cm-content")
      if (content) EditorView.findFromDOM(content)?.requestMeasure()
    }, { once: true })
    frame.append(image)
    return frame
  }

  ignoreEvent() { return false }
}

/** A picture that cannot be drawn says what it was, rather than leaving a gap
    or the browser's broken-image glyph. */
function missingPicture(alt: string) {
  const missing = document.createElement("span")
  missing.className = "cm-md-image-missing"
  missing.textContent = alt ? t("Image: {description}", { description: alt }) : t("Image")
  return missing
}

/** The same picture outside the text's own decorations, in a table's cell. */
export const pictureElement = (href: string, alt: string, location: DocumentLocation | null) =>
  new Picture(imageSource(href, location), alt).toDOM()

/** The label a callout's "[!type]" is drawn as: the type, as a word. */
class CalloutLabel extends WidgetType {
  constructor(readonly kind: string) { super() }
  eq(other: CalloutLabel) { return other.kind === this.kind }
  toDOM() {
    const label = document.createElement("span")
    label.className = "cm-md-callout-label"
    if (warningKinds.has(this.kind)) label.className = "cm-md-callout-label cm-md-callout-label-warning"
    label.textContent = this.kind.charAt(0).toUpperCase() + this.kind.slice(1).toLowerCase()
    return label
  }
}

/** "> [!NOTE]" opening a quote, as GitHub and Obsidian both write a callout,
    from the quote's own mark. */
const calloutOpening = /^(>\s?)(\[!([A-Za-z]+)\][+-]?)/

function calloutOf(state: EditorState, quote: { from: number }) {
  const opening = calloutOpening.exec(state.sliceDoc(quote.from, state.doc.lineAt(quote.from).to))
  if (!opening) return null
  const from = quote.from + opening[1].length
  return { kind: opening[3].toLowerCase(), from, to: from + opening[2].length }
}

const warningKinds = new Set(["warning", "caution", "danger", "error", "bug", "failure", "attention"])

const rule = Decoration.replace({ widget: new Rule() })
const bullet = Decoration.replace({ widget: new Bullet() })
const hidden = Decoration.replace({})
/** Words in brackets, or a picture, that nothing defines the target of. */
export const unlinked = Decoration.mark({ class: "cm-md-unlinked" })

/** How a quote is drawn: with a bar for each quote it is in, each in its own
    callout's ink. The outer one is the border its class gives it, and the ones
    further in are drawn by the style. */
export interface QuoteLook { className: string, style: string }

const plainQuote = { className: "cm-md-quote" }
const calloutQuote = { className: "cm-md-quote cm-md-callout" }
const warningQuote = { className: "cm-md-quote cm-md-callout cm-md-callout-warning" }

export function quoteLook(state: EditorState, quote: SyntaxNode): QuoteLook {
  const kinds: (string | undefined)[] = []
  for (let node: SyntaxNode | null = quote; node; node = node.parent) {
    if (node.name === "Blockquote") kinds.unshift(calloutOf(state, node)?.kind)
  }
  const [outer, ...inner] = kinds
  const { className } = !outer ? plainQuote : warningKinds.has(outer) ? warningQuote : calloutQuote
  if (!inner.length) return { className, style: "" }
  const bars = inner.map((kind) => (!kind ? "var(--border)" : warningKinds.has(kind) ? "var(--destructive)" : "var(--link)"))
  const style = [
    `--quote-depth: ${kinds.length}`,
    `background-image: ${bars.map((ink) => `linear-gradient(${ink}, ${ink})`).join(", ")}`,
    `background-position: ${bars.map((_, index) => `calc(${index + 1}rem + ${index * 2}px) 0`).join(", ")}`,
  ]
  // A callout's text is in full ink, whatever quote it stands in.
  if (inner.some(Boolean)) style.push("color: var(--foreground)")
  return { className, style: style.join("; ") }
}

/** Decorations for a block-level node, pushed onto found. Answers false when the
    node's children are not to be looked at. */
export function blockDecorations(
  view: EditorView, visible: readonly { from: number, to: number }[], node: SyntaxNodeRef, revealed: Set<number>, found: Range<Decoration>[],
): boolean | void {
  const { state } = view
  const lineOf = (pos: number) => state.doc.lineAt(pos).number
  switch (node.name) {
    case "FencedCode":
    case "CodeBlock":
      codeLines(state, node.node, visible, found)
      // In a quote, its marks stand among the code's lines and are not code.
      for (const mark of node.node.getChildren("QuoteMark")) hideQuoteMark(state, mark, revealed, found)
      return false
    case "Blockquote": {
      const { className, style } = quoteLook(state, node.node)
      // A quote's lines are met again for each quote inside it, the outer one
      // first, so the style that stays on a line is that of the innermost.
      const lead = leadInList(state, node.node)
      for (const start of linesOf(state, node.from, node.to)) {
        const indent = lead && `--quote-lead: ${lead}; --quote-indent: ${blanks(state, start)}`
        const styles = [style, indent].filter(Boolean).join("; ")
        found.push(Decoration.line({ class: className, attributes: styles ? { style: styles } : {} }).range(start))
      }
      const callout = calloutOf(state, node)
      if (callout && !revealed.has(lineOf(node.from))) {
        found.push(Decoration.replace({ widget: new CalloutLabel(callout.kind) }).range(callout.from, callout.to))
      }
      return
    }
    case "QuoteMark":
      hideQuoteMark(state, node, revealed, found)
      return
    case "HorizontalRule":
      if (!revealed.has(lineOf(node.from))) found.push(rule.range(node.from, node.to))
      return
    case "ListMark": {
      const item = node.node.parent
      if (item?.parent?.name !== "BulletList" || item.getChild("Task")) return
      if (revealed.has(lineOf(node.from))) return
      found.push(bullet.range(node.from, node.to))
      return
    }
    case "Image": {
      const shown = revealed.has(lineOf(node.from))
      // A description may run over two lines, and a line break cannot be drawn
      // over from here: such a picture stays as written.
      if (state.doc.lineAt(node.from).to < node.to) {
        found.push(unlinked.range(node.from, node.to))
        return false
      }
      const target = linkTarget(node.node, (from, to) => state.sliceDoc(from, to), referencesOf(state))
      const marks = node.node.getChildren("LinkMark")
      // Through a reference nothing defines, it is the text it was typed as.
      // One with its address beside it has the marks around that as well.
      if (!target && marks.length < 3) {
        found.push(unlinked.range(node.from, node.to))
        return false
      }
      if (shown) return
      const alt = marks.length >= 2 ? wordsOf(node.node, marks[0].to, marks[1].from, (from, to) => state.sliceDoc(from, to)) : ""
      const src = target ? imageSource(target.href, state.facet(documentLocation)) : null
      found.push(Decoration.replace({ widget: new Picture(src, alt) }).range(node.from, node.to))
      return false
    }
  }
}

const blanks = (state: EditorState, start: number) => /^ */.exec(state.doc.lineAt(start).text)![0].length

/** How many spaces a quote in a list is set in by, to stand under its item. */
function leadInList(state: EditorState, quote: SyntaxNode): number {
  let node: SyntaxNode | null = quote.parent
  while (node && node.name !== "ListItem") node = node.parent
  const line = state.doc.lineAt(quote.from)
  return node && !line.text.slice(0, quote.from - line.from).trim() ? quote.from - line.from : 0
}

/** Hides a quote's mark, and the space that belongs to it. */
function hideQuoteMark(state: EditorState, mark: { from: number, to: number }, revealed: Set<number>, found: Range<Decoration>[]) {
  if (revealed.has(state.doc.lineAt(mark.from).number)) return
  const after = state.sliceDoc(mark.to, mark.to + 1) === " " ? 1 : 0
  found.push(hidden.range(mark.from, mark.to + after))
}

function linesOf(state: EditorState, from: number, to: number): number[] {
  const starts: number[] = []
  for (let pos = from; pos <= to;) {
    const line = state.doc.lineAt(pos)
    starts.push(line.from)
    pos = line.to + 1
  }
  return starts
}
