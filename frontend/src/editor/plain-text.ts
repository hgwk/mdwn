import type { SyntaxNode } from "@lezer/common"

/** What Markdown's text reads as, where only its words are wanted: a picture's
    description, an address, a character written by its HTML name. */

const entity = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi

/** "&copy;" as the character it names; a name HTML does not know stays. The
    browser holds the list, and reads it here as text and never as markup. */
export function character(written: string): string {
  const reader = document.createElement("textarea")
  reader.innerHTML = written
  return reader.value
}

/** An address or a title: "\_" is "_", and "&amp;" is "&". */
export const unescaped = (written: string) =>
  written.replace(/\\([!-/:-@[-`{-~])/g, "$1").replace(entity, character)

const marks = new Set(["EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark", "LinkLabel", "LinkTitle"])

/** The words from one position to another inside a node, without the marks
    around them or the addresses behind them. */
export function wordsOf(node: SyntaxNode, from: number, to: number, slice: (from: number, to: number) => string): string {
  let text = ""
  let pos = from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from < from || child.to > to) continue
    text += slice(pos, child.from)
    pos = child.to
    if (marks.has(child.name) || (child.name === "URL" && isAddress(child))) continue
    if (child.name === "Escape") text += slice(child.from + 1, child.to)
    else if (child.name === "Entity") text += character(slice(child.from, child.to))
    else text += wordsOf(child, child.from, child.to, slice)
  }
  return text + slice(pos, to)
}

/** Whether a URL is where a link or a picture points, rather than an address
    written among its words, as in "[https://a.com](https://a.com)". */
export function isAddress(url: SyntaxNode): boolean {
  const parent = url.parent
  if (parent?.name !== "Link" && parent?.name !== "Image") return false
  const marks = parent.getChildren("LinkMark")
  return marks.length > 2 && url.from >= marks[1].to
}
