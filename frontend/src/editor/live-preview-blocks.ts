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
    if (!this.src) {
      frame.append(missingPicture(this.alt))
      return frame
    }
    const image = document.createElement("img")
    image.className = "cm-md-image"
    image.src = this.src
    image.alt = this.alt
    image.addEventListener("error", () => image.replaceWith(missingPicture(this.alt)), { once: true })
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

const rule = Decoration.replace({ widget: new Rule() })
const bullet = Decoration.replace({ widget: new Bullet() })
const hidden = Decoration.replace({})
const quoteLine = Decoration.line({ class: "cm-md-quote" })
const codeLine = Decoration.line({ class: "cm-md-codeblock" })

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
    case "Blockquote":
      for (const line of linesOf(state, node.from, node.to)) found.push(quoteLine.range(line))
      return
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
