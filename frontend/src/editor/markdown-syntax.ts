import { GFM, type MarkdownExtension } from "@lezer/markdown"

import { pastTheMark } from "@/editor/leading-mark"
import { t } from "@/lib/i18n"

const tilde = 126
const single = { resolve: "Strikethrough", mark: "StrikethroughMark" }
const isBlank = (text: string) => /^\s*$/.test(text)
const isPunctuation = (text: string) => /[\p{P}\p{S}]/u.test(text)

/**
 * GitHub strikes through words between single tildes too, "~gone~", which the
 * parser's own GFM leaves as text. The marks open and close where GitHub's do,
 * but not in a range: "1~2, 3~4" is struck through there, and with its tildes
 * hidden it would read as other numbers. So one does not open after a letter
 * or a number, nor close before a number.
 */
const singleTilde: MarkdownExtension = {
  parseInline: [{
    name: "SingleTilde",
    after: "Emphasis",
    parse(cx, next, pos) {
      if (next !== tilde || cx.char(pos + 1) === tilde || cx.char(pos - 1) === tilde) return -1
      const before = cx.slice(pos - 1, pos)
      const after = cx.slice(pos + 1, pos + 2)
      const opens = !isBlank(after) && (!isPunctuation(after) || isBlank(before) || isPunctuation(before))
      const closes = !isBlank(before) && (!isPunctuation(before) || isBlank(after) || isPunctuation(after))
      return cx.addDelimiter(single, pos, pos + 1, opens && !/[\p{L}\p{N}]/u.test(before), closes && !/\p{N}/u.test(after))
    },
  }],
}

const openBracket = 91, bang = 33
/** Looked no further than this for the other bracket, so a long paragraph of
    links is not read from end to end for each of them. */
const farthest = 1000

/** Where the bracket that closes what is open at a place is, or -1. */
function closingBracket(text: string, from: number): number {
  let depth = 0
  for (const { 0: token, index } of text.slice(from, from + farthest).matchAll(/\\.|(`+)(?!`).*?(?<!`)\1(?!`)|[[\]]/gs)) {
    if (token === "[") depth += 1
    else if (token === "]" && depth-- === 0) return from + index
  }
  return -1
}

/** Whether a bracket before this place is still open. */
function insideBrackets(text: string, at: number): boolean {
  let depth = 0
  for (let pos = at - 1; pos >= Math.max(0, at - farthest); pos -= 1) {
    if (text[pos - 1] === "\\") continue
    if (text[pos] === "]") depth += 1
    else if (text[pos] === "[" && depth-- === 0) return true
  }
  return false
}

/**
 * "[[1]](address)" and "[Fix [bug] in x](address)" are links with brackets among
 * their words. The parser takes any words in brackets for a link by themselves,
 * and as no link may hold another, the one around them was lost. Brackets with
 * no address of their own, inside a link that has one, are read as text.
 */
const bracketsInLink: MarkdownExtension = {
  defineNodes: ["Brackets"],
  parseInline: [{
    name: "Brackets",
    before: "Link",
    parse(cx, next, pos) {
      if (next !== openBracket || cx.char(pos - 1) === bang) return -1
      const text = cx.slice(cx.offset, cx.end)
      const at = pos - cx.offset
      if (!insideBrackets(text, at)) return -1
      const close = closingBracket(text, at + 1)
      if (close < 0 || /[([]/.test(text.charAt(close + 1))) return -1
      const outer = closingBracket(text, close + 1)
      if (outer < 0 || text[outer + 1] !== "(") return -1
      return cx.addElement(cx.elt("Brackets", pos, cx.offset + close + 1, cx.parser.parseInline(text.slice(at + 1, close), pos + 1)))
    },
  }],
}

/** "[^1]: a note", on a line of its own. */
const noteOpening = /^\[\^[^\]\s]+\]:(?=\s|$)[ \t]*/
const setIn = 4

/** A footnote's note, and what is set in by four spaces under it: read as
    Markdown's own parser reads it, its second paragraph was a block of code. */
const footnoteNotes: MarkdownExtension = {
  defineNodes: [{
    name: "FootnoteNote",
    block: true,
    composite(_cx, line) {
      if (line.next < 0) return true
      if (line.indent < line.baseIndent + setIn) return false
      line.moveBaseColumn(line.baseIndent + setIn)
      return true
    },
  }],
  parseBlock: [{
    name: "FootnoteNote",
    before: "LinkReference",
    parse(cx, line) {
      const opening = line.indent < line.baseIndent + setIn && noteOpening.exec(line.text.slice(line.pos))
      if (!opening) return false
      cx.startComposite("FootnoteNote", line.pos)
      line.moveBase(line.pos + opening[0].length)
      return null
    },
    endLeaf: (_cx, line) => line.indent < line.baseIndent + setIn && noteOpening.test(line.text.slice(line.pos)),
  }],
}

/** Hashes, a tab, the words, and the hashes that may close them. */
const tabHeading = /^(#{1,6})\t(.*?)(?:([ \t])(#+))?[ \t]*$/

/** "#\tTitle": a tab after the hashes does as well as a space, but the parser
    knows only the space. */
const tabbedHeadings: MarkdownExtension = {
  parseBlock: [{
    name: "TabHeading",
    before: "ATXHeading",
    parse(cx, line) {
      const heading = tabHeading.exec(line.text.slice(line.pos))
      if (!heading) return false
      const [, hashes, words, gap, closing] = heading
      const from = cx.lineStart + line.pos
      const start = from + hashes.length + 1
      const parts = [cx.elt("HeaderMark", from, from + hashes.length), ...cx.parser.parseInline(words, start)]
      const end = start + words.length + (gap ?? "").length
      if (closing) parts.push(cx.elt("HeaderMark", end, end + closing.length))
      cx.addElement(cx.elt(`ATXHeading${hashes.length}`, from, cx.lineStart + line.text.length, parts))
      cx.nextLine()
      return true
    },
    endLeaf: (_cx, line) => line.indent < line.baseIndent + setIn && tabHeading.test(line.text.slice(line.pos)),
  }],
}

/** The Markdown a document is read as, in its text and in its tables' cells. */
export const markdownSyntax: MarkdownExtension = [GFM, singleTilde, bracketsInLink, footnoteNotes, tabbedHeadings, pastTheMark]
