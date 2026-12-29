import { type EditorState, StateField, type Text, type Transaction } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"

import { FenceTracker } from "@/editor/fences"
import { isAddress, unescaped } from "@/editor/plain-text"

/**
 * Where a link or a picture points, however GFM lets it be written: with its
 * address beside it, or through a reference - "[text][ref]", "[ref][]" or
 * "[ref]" - that a "[ref]: address" line defines anywhere in the document. The
 * parser marks the shape of a reference without checking that it is defined.
 *
 * Definitions are found by reading lines rather than the syntax tree: they
 * usually stand at the end of a document, where the parser may not have been.
 * They are read again only when an edit touches a line that could be one.
 */

export interface LinkTarget { href: string, title: string }
export type LinkReferences = ReadonlyMap<string, LinkTarget>

const label = String.raw`\[((?:[^[\]\\]|\\.)+)\]:`
const title = String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)`
/** Its address and its title may each stand on the next line. */
const definition = new RegExp(String.raw`^ {0,3}${label}[ \t]*\n?[ \t]*(<[^<>\n]*>|[^\s<]\S*)(?:(?:[ \t]+|[ \t]*\n[ \t]*)(${title}))?[ \t]*(?=\n|$)`)
const opening = /^(?: {0,3}>)* {0,3}\[/
/** Lines that end by themselves, so what follows is not more of a paragraph. */
const standsAlone = /^ {0,3}(?:#{1,6}(?:\s|$)|([-*_])[ \t]*(?:\1[ \t]*){2,}$)/

const labelKey = (label: string) => label.trim().replace(/\s+/g, " ").toLowerCase()
const withoutBrackets = (address: string) => unescaped(address.trim().replace(/^<(.*)>$/, "$1"))
const withoutQuotes = (title: string) => unescaped(title.slice(1, -1))
const withoutQuoteMarks = (line: string) => line.replace(/^(?: {0,3}> ?)+/, "")

/** As far as a definition is read: a long list of them is one paragraph, and
    reading to its end from every line took the square of its length. */
const longest = 8

/** The lines from this one on that could be one definition: to the end of the
    paragraph, or as far as one is read. */
function paragraphFrom(state: EditorState, number: number): string {
  const lines: string[] = []
  for (let at = number; at <= Math.min(state.doc.lines, number + longest - 1); at += 1) {
    const line = withoutQuoteMarks(state.doc.line(at).text)
    if (!line.trim()) break
    lines.push(line)
  }
  return lines.join("\n")
}

/** The definition a line opens. Most stand whole on the line, title and all,
    and there is no more to read for those. */
function definitionAt(state: EditorState, number: number, line: string): RegExpExecArray | null {
  const alone = definition.exec(withoutQuoteMarks(line))
  return alone?.[3] ? alone : definition.exec(paragraphFrom(state, number))
}

function definitionsIn(state: EditorState): LinkReferences {
  const found = new Map<string, LinkTarget>()
  const fences = new FenceTracker()
  let number = 0
  let inParagraph = false
  // Lines already read as the rest of a definition.
  let read = 0
  for (const iter = state.doc.iterLines(); !iter.next().done;) {
    number += 1
    if (number <= read) continue
    if (fences.step(iter.value) !== null) { inParagraph = false; continue }
    // A definition cannot break into a paragraph.
    const match = !inParagraph && opening.test(iter.value) ? definitionAt(state, number, iter.value) : null
    if (!match) {
      const text = withoutQuoteMarks(iter.value)
      inParagraph = text.trim() !== "" && !standsAlone.test(text)
      continue
    }
    read = number + match[0].split("\n").length - 1
    // "[^1]: note" is a footnote.
    if (match[1].startsWith("^")) continue
    const key = labelKey(match[1])
    // The first definition of a label is the one that counts.
    if (key && !found.has(key)) found.set(key, { href: withoutBrackets(match[2]), title: withoutQuotes(match[3] ?? "") })
  }
  return found
}

/** Whether an edit touched a definition, before it or after, or the lines
    around one - its title below it, the paragraph above it - or changed a line
    that is a fence, which could take one into code. */
function mayMoveDefinitions(tr: Transaction): boolean {
  let may = false
  const near = (doc: Text, from: number, to: number) => {
    const first = doc.lineAt(from), last = doc.lineAt(to)
    return /`{3}|~{3}/.test(doc.sliceString(first.from, last.to)) || doc.sliceString(
      doc.line(Math.max(1, first.number - 2)).from,
      doc.line(Math.min(doc.lines, last.number + 1)).to,
    ).includes("]:")
  }
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    may ||= near(tr.startState.doc, fromA, toA) || near(tr.state.doc, fromB, toB)
  })
  return may
}

export const linkReferences = StateField.define<LinkReferences>({
  create: definitionsIn,
  update: (value, tr) => (tr.docChanged && mayMoveDefinitions(tr) ? definitionsIn(tr.state) : value),
})

const none: LinkReferences = new Map()
export const referencesOf = (state: EditorState) => state.field(linkReferences, false) ?? none

/** What a Link or Image node points to, or null when it names a reference that
    nothing defines - which makes it the text it was typed as. */
export function linkTarget(node: SyntaxNode, slice: (from: number, to: number) => string, references: LinkReferences): LinkTarget | null {
  const url = node.getChildren("URL").find(isAddress)
  if (url) {
    const title = node.getChild("LinkTitle")
    return { href: withoutBrackets(slice(url.from, url.to)), title: title ? withoutQuotes(slice(title.from, title.to)) : "" }
  }
  const label = node.getChild("LinkLabel")
  const marks = node.getChildren("LinkMark")
  // "[words]()" has the place for an address, and nothing in it.
  if (marks.length > 2) return null
  const named = label ? slice(label.from + 1, label.to - 1) : ""
  const text = named || (marks.length >= 2 ? slice(marks[0].to, marks[1].from) : "")
  return references.get(labelKey(text)) ?? null
}

/** The address of a URL that stands in the text by itself. GFM lets a web
    address start at "www." and a mail address go without its scheme. */
export function bareAddress(text: string): string {
  if (/^www\./i.test(text)) return `http://${text}`
  return /^[^\s:/]+@/.test(text) ? `mailto:${text}` : text
}

/** What a drawn link says on hover: its title, and the address it hides. */
export const linkHint = ({ href, title }: LinkTarget) => (title ? `${title}\n${href}` : href)
