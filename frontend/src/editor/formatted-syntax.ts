import { type MarkedExtension, type TokenizerAndRendererExtension, type Tokens, Tokenizer } from "marked"

import { inlineMath } from "@/editor/math"

/** The parts of a document only MDWN draws, read for a formatted copy as part of
    the Markdown, so that code which only looks like one of them stays as it is. */

export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const raised = (label: string) => `<sup>${escapeHtml(label)}</sup>`

/** Where a paragraph would have to end for one of them to begin, or a piece of
    text: what is found is looked at again by the tokenizer. */
const startsAt = (shape: RegExp) => (source: string) => {
  const found = shape.exec(source)
  return found ? found.index + found[0].length - found[0].trimStart().length : undefined
}

const citation: TokenizerAndRendererExtension = {
  name: "citation",
  level: "inline",
  start: startsAt(/\[\^/),
  tokenizer(source) {
    const cited = /^\[\^([^\]\s]+)\]/.exec(source)
    return cited ? { type: "citation", raw: cited[0], label: cited[1] } : undefined
  },
  renderer: ({ label }) => raised(label),
}

const noteStart = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*/
const indented = /^(?: {4}|\t)/
const otherBlock = /^ {0,3}(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|`{3}|~{3})/

/** The lines of a note: those of its paragraph, then any set in by four spaces. */
function noteLines(source: string): number {
  const lines = source.split("\n")
  let end = 1
  let inParagraph = true
  for (let at = 1; at < lines.length; at += 1) {
    if (!lines[at].trim()) { inParagraph = false; continue }
    if (!indented.test(lines[at]) && (!inParagraph || noteStart.test(lines[at]) || otherBlock.test(lines[at]))) break
    end = at + 1
  }
  return end
}

const note: TokenizerAndRendererExtension = {
  name: "note",
  level: "block",
  start: startsAt(/\n {0,3}\[\^[^\]\s]+\]:/),
  tokenizer(source) {
    const opening = noteStart.exec(source)
    if (!opening) return undefined
    const lines = source.split("\n")
    const raw = lines.slice(0, noteLines(source)).join("\n")
    const body = raw.slice(opening[0].length).split("\n").map((line) => line.replace(indented, "")).join("\n")
    return { type: "note", raw, label: opening[1], tokens: this.lexer.blockTokens(body, []) }
  },
  renderer({ label, tokens }) {
    const said = this.parser.parse(tokens ?? [])
    return said.startsWith("<p>") ? `<p>${raised(label)} ${said.slice(3)}` : `<p>${raised(label)}</p>\n${said}`
  },
}

/** TeX to the letter: read as Markdown it lost its backslashes. */
const formula: TokenizerAndRendererExtension = {
  name: "formula",
  level: "inline",
  start: startsAt(/\$/),
  tokenizer(source) {
    const written = new RegExp(`^(?:\\$\\$[^\\n]+?\\$\\$|${inlineMath.source})`).exec(source)
    return written ? { type: "formula", raw: written[0] } : undefined
  },
  renderer: ({ raw }) => escapeHtml(raw),
}

const formulaBlock: TokenizerAndRendererExtension = {
  name: "formulaBlock",
  level: "block",
  start: startsAt(/\n {0,3}\$\$[ \t]*\n/),
  tokenizer(source) {
    const written = /^ {0,3}\$\$[ \t]*\n(?:[^\n]*\n)*?[ \t]*\$\$[ \t]*(?:\n|$)/.exec(source)
    return written ? { type: "formulaBlock", raw: written[0] } : undefined
  },
  renderer: ({ raw }) => `<p>${escapeHtml(raw.trim()).replace(/\n/g, "<br>")}</p>\n`,
}

const highlighted: TokenizerAndRendererExtension = {
  name: "highlighted",
  level: "inline",
  start: startsAt(/==/),
  tokenizer(source) {
    const written = /^==([^\s=](?:.*?[^\s=\\])?)==(?!=)/.exec(source)
    return written ? { type: "highlighted", raw: written[0], tokens: this.lexer.inlineTokens(written[1]) } : undefined
  },
  renderer({ tokens }) { return `<mark>${this.parser.parseInline(tokens ?? [])}</mark>` },
}

const calloutOpening = /^( {0,3}>[ \t]?)\[!([A-Za-z]+)\][+-]?([^\n]*)/
const goesOn = /^\n {0,3}>[ \t]*[^\s>]/

export const formattedSyntax: MarkedExtension = {
  extensions: [citation, note, formula, formulaBlock, highlighted],
  tokenizer: {
    // A callout's type as the bold word it is drawn as, on a line of its own.
    blockquote(source): Tokens.Blockquote | undefined | false {
      const opening = calloutOpening.exec(source)
      if (!opening) return false
      const [written, quote, kind, title] = opening
      const after = source.slice(written.length)
      const named = `${quote}**${kind.charAt(0).toUpperCase()}${kind.slice(1).toLowerCase()}**${title}${goesOn.test(after) ? "  " : ""}`
      const token = Tokenizer.prototype.blockquote.call(this, named + after)
      return token && { ...token, raw: source.slice(0, token.raw.length + written.length - named.length) }
    },
  },
}
