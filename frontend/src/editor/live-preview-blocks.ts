import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, type EditorView, WidgetType } from "@codemirror/view"
import type { SyntaxNodeRef } from "@lezer/common"

import { documentLocation, imageSource } from "@/editor/document-location"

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
  missing.textContent = alt ? `Image: ${alt}` : "Image"
  return missing
}

/** The label a callout's "[!type]" is drawn as: the type, as a word. */
class CalloutLabel extends WidgetType {
  constructor(readonly kind: string) { super() }
  eq(other: CalloutLabel) { return other.kind === this.kind }
  toDOM() {
    const label = document.createElement("span")
    label.className = "cm-md-callout-label"
    label.textContent = this.kind.charAt(0).toUpperCase() + this.kind.slice(1).toLowerCase()
    return label
  }
}

/** "> [!NOTE]" opening a quote, as GitHub and Obsidian both write a callout. */
const calloutOpening = /^(\s*>\s?)(\[!([A-Za-z]+)\][+-]?)/
const warningKinds = new Set(["warning", "caution", "danger", "error", "bug", "failure", "attention"])

const rule = Decoration.replace({ widget: new Rule() })
const bullet = Decoration.replace({ widget: new Bullet() })
const hidden = Decoration.replace({})
const quoteLine = Decoration.line({ class: "cm-md-quote" })
const codeLine = Decoration.line({ class: "cm-md-codeblock" })
const calloutLine = Decoration.line({ class: "cm-md-quote cm-md-callout" })
const warningLine = Decoration.line({ class: "cm-md-quote cm-md-callout cm-md-callout-warning" })

/** Decorations for a block-level node, pushed onto found. Answers false when the
    node's children are not to be looked at. */
export function blockDecorations(
  view: EditorView, node: SyntaxNodeRef, revealed: Set<number>, found: Range<Decoration>[],
): boolean | void {
  const { state } = view
  const lineOf = (pos: number) => state.doc.lineAt(pos).number
  switch (node.name) {
    case "FencedCode":
    case "CodeBlock":
      for (const line of linesOf(state, node.from, node.to)) found.push(codeLine.range(line))
      return false
    case "Blockquote": {
      const first = state.doc.lineAt(node.from)
      const callout = calloutOpening.exec(first.text)
      const kind = callout?.[3].toLowerCase()
      const line = !kind ? quoteLine : warningKinds.has(kind) ? warningLine : calloutLine
      for (const start of linesOf(state, node.from, node.to)) found.push(line.range(start))
      if (callout && kind && !revealed.has(first.number)) {
        const from = first.from + callout[1].length
        found.push(Decoration.replace({ widget: new CalloutLabel(kind) }).range(from, from + callout[2].length))
      }
      return
    }
    case "QuoteMark": {
      if (revealed.has(lineOf(node.from))) return
      const after = state.sliceDoc(node.to, node.to + 1) === " " ? 1 : 0
      found.push(hidden.range(node.from, node.to + after))
      return
    }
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
      if (revealed.has(lineOf(node.from))) return
      const url = node.node.getChild("URL")
      const marks = node.node.getChildren("LinkMark")
      const alt = marks.length >= 2 ? state.sliceDoc(marks[0].to, marks[1].from) : ""
      const src = url ? imageSource(state.sliceDoc(url.from, url.to), state.facet(documentLocation)) : null
      found.push(Decoration.replace({ widget: new Picture(src, alt) }).range(node.from, node.to))
      return false
    }
  }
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
