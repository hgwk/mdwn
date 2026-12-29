import type { SyntaxNode } from "@lezer/common"
import type { EditorView } from "@codemirror/view"
import { type MarkdownConfig, parser } from "@lezer/markdown"

import { documentLocation } from "@/editor/document-location"
import { footnote } from "@/editor/footnotes"
import { commentMark } from "@/editor/html-comments"
import { attributesOf, htmlLink, htmlPicture } from "@/editor/html-tags"
import { highlight, htmlMarks, htmlPair } from "@/editor/inline-html"
import { bareAddress, linkHint, type LinkReferences, linkTarget, type LinkTarget } from "@/editor/link-references"
import { pictureElement } from "@/editor/live-preview-blocks"
import { markdownSyntax } from "@/editor/markdown-syntax"
import { Formula, inlineMath, katexReady, load } from "@/editor/math"
import { character, wordsOf } from "@/editor/plain-text"

/**
 * The text of a table's cell drawn as what it means. A drawn table stands in
 * front of its Markdown, so the decorations that draw the rest of the document
 * never reach inside it: its cells are read and drawn here, with the same
 * classes. What the parser does not know - mathematics, highlights, footnotes,
 * the few HTML tags - is found by the shapes the rest of the document uses.
 * Other HTML is left as the text it is, except a picture, and <br>, which is the
 * only way to break a line in a cell.
 */

/** An inline parser for text of a shape, tried where its first character is.
    `inside` is the part of it read as Markdown in turn, where there is one. */
function shaped(name: string, first: string, shape: RegExp, inside?: (match: RegExpExecArray) => { at: number, text: string }, before?: string): MarkdownConfig {
  const here = new RegExp(shape.source, shape.flags.replace("g", "y"))
  return {
    defineNodes: [name],
    parseInline: [{
      name,
      before,
      parse(cx, next, pos) {
        if (next !== first.charCodeAt(0)) return -1
        // The whole text, so a shape can look at what stands before it.
        here.lastIndex = pos - cx.offset
        const match = here.exec(cx.slice(cx.offset, cx.end))
        if (!match) return -1
        const words = inside?.(match)
        return cx.addElement(cx.elt(name, pos, pos + match[0].length, words && cx.parser.parseInline(words.text, pos + words.at)))
      },
    }],
  }
}

const cellParser = parser.configure([
  markdownSyntax,
  shaped("Math", "$", inlineMath),
  shaped("Footnote", "[", footnote, undefined, "Link"),
  shaped("Highlight", "=", highlight, (match) => ({ at: 2, text: match[1] })),
  shaped("HtmlPair", "<", htmlPair, (match) => ({ at: match[0].indexOf(">") + 1, text: match[3] }), "HTMLTag"),
])

const styles: Record<string, string | undefined> = {
  StrongEmphasis: "cm-md-strong",
  Emphasis: "cm-md-emphasis",
  Strikethrough: "cm-md-strikethrough",
  InlineCode: "cm-md-code",
}
const marks = new Set(["EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark"])

/** A word first, so a cell's "# 1" or "- a" is read as text and not as a block. */
const lead = "x "

export function drawCellText(into: HTMLElement, text: string, references: LinkReferences, view: EditorView) {
  const source = lead + text
  const slice = (from: number, to: number) => source.slice(from, to)

  /** The text from one position to another, with the nodes in it drawn. */
  const between = (parent: HTMLElement, node: SyntaxNode, from: number, to: number) => {
    let pos = from
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.from < from || child.to > to) continue
      parent.append(slice(pos, child.from))
      draw(parent, child)
      pos = child.to
    }
    parent.append(slice(pos, to))
  }

  const link = (parent: HTMLElement, target: LinkTarget) => {
    const drawn = document.createElement("span")
    drawn.className = "cm-md-link"
    drawn.title = linkHint(target)
    drawn.dataset.href = target.href
    parent.append(drawn)
    return drawn
  }

  const draw = (parent: HTMLElement, node: SyntaxNode) => {
    const style = styles[node.name]
    if (style) {
      const drawn = document.createElement("span")
      drawn.className = style
      between(drawn, node, node.from, node.to)
      parent.append(drawn)
    } else if (node.name === "Link" || node.name === "Image") {
      const target = linkTarget(node, slice, references)
      const [open, close] = node.getChildren("LinkMark")
      if (!target && node.name === "Link") {
        // Brackets that make no link are text, around text drawn as any other.
        parent.append(slice(open.from, open.to))
        between(parent, node, open.to, close.from)
        parent.append(slice(close.from, node.to))
      } else if (!target) parent.append(slice(node.from, node.to))
      else if (node.name === "Image") parent.append(pictureElement(target.href, wordsOf(node, open.to, close.from, slice), view.state.facet(documentLocation)))
      else between(link(parent, target), node, open.to, close.from)
    } else if (node.name === "URL") {
      const address = slice(node.from, node.to)
      // Among a link's words it is one of them.
      if (parent.closest(".cm-md-link")) parent.append(address)
      else link(parent, { href: bareAddress(address), title: "" }).append(address)
    } else if (node.name === "Autolink" || node.name === "Brackets") between(parent, node, node.from, node.to)
    else if (node.name === "Math") {
      parent.append(new Formula(slice(node.from + 1, node.to - 1).trim(), false).toDOM())
      if (!katexReady()) load(view)
    } else if (node.name === "Footnote") {
      const [, label, colon = ""] = new RegExp(footnote.source).exec(slice(node.from, node.to))!
      const drawn = document.createElement("span")
      drawn.className = "cm-md-footnote"
      drawn.textContent = label
      drawn.dataset.footnote = label
      parent.append(drawn, colon)
    } else if (node.name === "Highlight" || node.name === "HtmlPair") {
      const written = slice(node.from, node.to)
      const html = node.name === "HtmlPair"
      const target = html && /^<a\b/i.test(written) ? htmlLink(attributesOf(written.slice(0, written.indexOf(">") + 1))) : null
      const drawn = target ? link(parent, target) : document.createElement("span")
      if (!target) drawn.className = htmlMarks[html ? /\w+/.exec(written)![0].toLowerCase() : "mark"]?.spec.class ?? ""
      between(drawn, node, node.from + (html ? written.indexOf(">") + 1 : 2), node.to - (html ? written.length - written.lastIndexOf("</") : 2))
      parent.append(drawn)
    } else if (node.name === "Entity") parent.append(character(slice(node.from, node.to)))
    else if (node.name === "Escape") parent.append(slice(node.from + 1, node.to))
    else if (node.name === "Comment") parent.append(commentMark(slice(node.from, node.to)))
    else if (node.name === "HTMLTag" && /^<img\s/i.test(slice(node.from, node.to))) parent.append(htmlPicture(attributesOf(slice(node.from, node.to)), view.state.facet(documentLocation)))
    else if (node.name === "HTMLTag" && /^<br\s*\/?>$/i.test(slice(node.from, node.to))) parent.append(document.createElement("br"))
    else if (!marks.has(node.name)) parent.append(slice(node.from, node.to))
  }

  const paragraph = cellParser.parse(source).topNode.firstChild
  if (paragraph) between(into, paragraph, lead.length, source.length)
}
