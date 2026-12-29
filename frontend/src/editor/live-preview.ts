import { syntaxTree } from "@codemirror/language"
import { type EditorState, type Extension, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"

import { blockDecorations, unlinked } from "@/editor/live-preview-blocks"
import { linkHint, linkReferences, linkTarget, referencesOf } from "@/editor/link-references"
import { textRedraws } from "@/editor/redraw"
import { character, isAddress } from "@/editor/plain-text"
import { taskCheckbox } from "@/editor/task-checkbox"
import { frontMatterEnd, frontMatterLines } from "@/editor/front-matter"

/** Markdown drawn as what it means, in the surface that still holds the text.
 *
 *  Nothing here rewrites the document. The formatted view is read-only for a
 *  reason - Milkdown normalises Markdown when it serialises, so a rendered
 *  surface that owns the bytes rewrites the reader's file - and this avoids that
 *  question entirely by only drawing over the text. Every byte stays where the
 *  reader typed it, which the first test in the suite pins.
 *
 *  The syntax the meaning is made of is hidden rather than deleted, and revealed
 *  again on the line the caret is on, so the reader can always see and edit the
 *  Markdown they are actually writing. */

const hidden = Decoration.replace({})

const marked = {
  heading1: Decoration.mark({ class: "cm-md-heading cm-md-heading-1" }),
  heading2: Decoration.mark({ class: "cm-md-heading cm-md-heading-2" }),
  heading3: Decoration.mark({ class: "cm-md-heading cm-md-heading-3" }),
  strong: Decoration.mark({ class: "cm-md-strong" }),
  emphasis: Decoration.mark({ class: "cm-md-emphasis" }),
  strikethrough: Decoration.mark({ class: "cm-md-strikethrough" }),
  code: Decoration.mark({ class: "cm-md-code" }),
  link: Decoration.mark({ class: "cm-md-link" }),
}

const headingMark: Record<string, typeof marked.heading1 | undefined> = {
  ATXHeading1: marked.heading1,
  SetextHeading1: marked.heading1,
  ATXHeading2: marked.heading2,
  SetextHeading2: marked.heading2,
  ATXHeading3: marked.heading3,
  ATXHeading4: marked.heading3,
  ATXHeading5: marked.heading3,
  ATXHeading6: marked.heading3,
}

/** Room above a heading, as the preview gave it, set on the heading's line. */
const headingLine: Record<string, Decoration | undefined> = {
  ATXHeading1: Decoration.line({ class: "cm-md-heading-line-1" }),
  SetextHeading1: Decoration.line({ class: "cm-md-heading-line-1" }),
  ATXHeading2: Decoration.line({ class: "cm-md-heading-line-2" }),
  SetextHeading2: Decoration.line({ class: "cm-md-heading-line-2" }),
  ATXHeading3: Decoration.line({ class: "cm-md-heading-line-3" }),
}

const inlineMark: Record<string, typeof marked.strong | undefined> = {
  StrongEmphasis: marked.strong,
  Emphasis: marked.emphasis,
  Strikethrough: marked.strikethrough,
  InlineCode: marked.code,
}

/** The syntax that carries meaning without being read: the hashes of a heading,
    the asterisks around bold, the brackets and target of a link. Fence marks are
    not here - a fenced block is literal text and its fences are part of what it
    says - so CodeMark is hidden only inside inline code, checked below. */
const hiddenMarks = new Set([
  "HeaderMark", "EmphasisMark", "StrikethroughMark", "LinkMark", "CodeMark", "URL", "LinkLabel", "LinkTitle",
])

/** "&copy;" drawn as the character it names. */
class Character extends WidgetType {
  constructor(readonly written: string) { super() }
  eq(other: Character) { return other.written === this.written }
  toDOM() {
    const drawn = document.createElement("span")
    drawn.textContent = character(this.written)
    return drawn
  }
  ignoreEvent() { return false }
}

/** Lines the caret or a selection touches, where nothing is hidden. A reader
    editing a heading needs to see the hashes they are editing. */
function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number
    const last = state.doc.lineAt(range.to).number
    for (let line = first; line <= last; line += 1) lines.add(line)
  }
  return lines
}

/** Characters drawn either way of a view with nothing measured in it. */
const unmeasured = 10_000

/** What to draw over. The visible ranges keep the work proportional to the pane
    rather than to the file, but a view that has not been measured yet reports
    none, as one does for a moment after a long jump - and drawing nothing then
    would show the reader a frame of raw syntax. About a screen from where it is,
    then: the whole of a megabyte took a tenth of a second. */
function rangesToDraw(view: EditorView): readonly { from: number; to: number }[] {
  if (view.visibleRanges.length > 0) return view.visibleRanges
  const { from, to } = view.viewport
  return [{ from: Math.max(0, from - unmeasured), to: Math.min(view.state.doc.length, to + unmeasured) }]
}

const blank = /[ \t]/

/** What to hide for a mark, or null for one that must stay.
 *
 *  The blanks around a heading's hashes belong to the syntax, not to the heading.
 *  Left behind, the one after the opening hashes indented every heading by a
 *  character - 9px against the body text beside it in the app - and the one
 *  before a closing hash left the heading ending in a space.
 *
 *  A setext underline is a whole line of syntax, and a line cannot be hidden this
 *  way: the row stays behind as an empty one, so the document appears to have
 *  gained a blank line nobody typed. It is left visible instead. */
function hiddenSpan(
  state: EditorState, name: string, parent: string, from: number, to: number,
): { from: number; to: number } | null {
  // A label or a title may run onto another line, and a line break cannot be
  // hidden this way: it is left as written.
  if (to > state.doc.lineAt(from).to) return null
  if (name === "LinkTitle") {
    let start = from
    while (blank.test(state.sliceDoc(start - 1, start))) start -= 1
    return { from: start, to }
  }
  if (name !== "HeaderMark") return { from, to }
  if (!parent.startsWith("ATXHeading")) return null

  const line = state.doc.lineAt(from)
  if (to >= line.to) {
    let start = from
    while (start > line.from && blank.test(state.doc.sliceString(start - 1, start))) start -= 1
    return { from: start, to }
  }
  let end = to
  while (end < line.to && blank.test(state.doc.sliceString(end, end + 1))) end += 1
  return { from, to: end }
}

/** A setext heading's weight belongs to its words, all the lines of them, not to
    the underline it is written with, and the node covers both. */
function styledTo(state: EditorState, name: string, from: number, to: number): number {
  if (!name.startsWith("SetextHeading")) return to
  return Math.max(from, state.doc.lineAt(to).from - 1)
}

function decorations(view: EditorView): DecorationSet {
  // Collected and handed to Decoration.set to be sorted. A builder wants them in
  // order and they are not produced in one: a heading's own span is entered
  // before the hashes inside it, which start at the same offset.
  const found: Range<Decoration>[] = []
  const revealed = revealedLines(view.state)
  const tree = syntaxTree(view.state)
  const references = referencesOf(view.state)
  const targetOf = (link: SyntaxNode) => linkTarget(link, (from, to) => view.state.sliceDoc(from, to), references)

  const matterEnd = frontMatterEnd(view.state)
  if (matterEnd >= 0) found.push(...frontMatterLines(view.state, matterEnd))
  for (const { from, to } of rangesToDraw(view)) {
    tree.iterate({
      from,
      to,
      enter: (node) => {
        // The opening field block is the file's data, drawn as itself.
        if (node.from <= matterEnd) return node.name === "Document"
        // Rules, quotes, bullets, pictures, and code blocks, which are literal
        // - fences and language included - and are not looked inside.
        if (blockDecorations(view, [{ from, to }], node, revealed, found) === false) return false

        // "[words]" is a link only if a reference somewhere defines it, which
        // the parser does not check - and "[[note]]" is written by readers who
        // have used Obsidian. Undefined, neither is drawn as a link, so neither
        // loses its brackets. A link's address is hidden off the caret's line,
        // so it shows on hover.
        if (node.name === "Link") {
          const target = targetOf(node.node)
          if (!target) {
            found.push(unlinked.range(node.from, node.to))
            return
          }
          found.push(Decoration.mark({ class: "cm-md-link", attributes: { title: linkHint(target) } }).range(node.from, node.to))
          return
        }

        // "[^1]: Ibid." reads to the parser as a link reference whose address is
        // "Ibid.". It is a footnote, which footnotes.ts draws; as a link its
        // colon went missing and its word became an address to follow.
        if (node.name === "LinkReference" && view.state.sliceDoc(node.from, node.from + 2) === "[^") return false

        // An address on its own, or in angle brackets, is a link too. Among the
        // words of a link it is one of them.
        if (node.name === "URL" && !isAddress(node.node)) {
          const link = node.node.parent
          if (link?.name !== "Link" || !targetOf(link)) found.push(marked.link.range(node.from, node.to))
          return
        }

        const line = headingLine[node.name]
        if (line) found.push(line.range(view.state.doc.lineAt(node.from).from))

        const style = headingMark[node.name] ?? inlineMark[node.name]
        if (style) {
          const styleTo = styledTo(view.state, node.name, node.from, node.to)
          if (styleTo > node.from) found.push(style.range(node.from, styleTo))
        }

        if (node.name === "TaskMarker") {
          if (revealed.has(view.state.doc.lineAt(node.from).number)) return
          const box = taskCheckbox(view.state, node)
          if (box) found.push(box)
          return
        }

        // "\*" is written so the asterisk is read as itself; what it means is
        // the asterisk, so only the backslash steps aside.
        // The same for the one that breaks a line.
        if (node.name === "Escape" || (node.name === "HardBreak" && view.state.sliceDoc(node.from, node.from + 1) === "\\")) {
          if (!revealed.has(view.state.doc.lineAt(node.from).number)) found.push(hidden.range(node.from, node.from + 1))
          return
        }

        if (node.name === "Entity") {
          if (revealed.has(view.state.doc.lineAt(node.from).number)) return
          found.push(Decoration.replace({ widget: new Character(view.state.sliceDoc(node.from, node.to)) }).range(node.from, node.to))
          return
        }

        if (!hiddenMarks.has(node.name) || node.from === node.to) return
        // Brackets that make no link are text.
        if (node.node.parent?.name === "Link" && !targetOf(node.node.parent)) return
        // A reference's definition is drawn nowhere else, so it is all there.
        if (node.node.parent?.name === "LinkReference") return
        // Inline code keeps its backticks out of the way; a fence's would be part
        // of the text, but a fence never reaches here.
        if (node.name === "CodeMark" && node.node.parent?.name !== "InlineCode") return
        if (revealed.has(view.state.doc.lineAt(node.from).number)) return
        const span = hiddenSpan(
          view.state, node.name, node.node.parent?.name ?? "", node.from, node.to,
        )
        if (span) found.push(hidden.range(span.from, span.to))
      },
    })
  }
  return Decoration.set(found, true)
}

export function livePreview(): Extension {
  return [linkReferences, ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = decorations(view)
      }

      update(update: ViewUpdate) {
        // Selection too: moving the caret onto a line reveals that line's syntax.
        if (update.selectionSet || textRedraws(update)) {
          this.decorations = decorations(update.view)
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )]
}
