import { syntaxTree } from "@codemirror/language"
import { type EditorState, type Extension, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { blockDecorations } from "@/editor/live-preview-blocks"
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
  Link: marked.link,
}

/** The syntax that carries meaning without being read: the hashes of a heading,
    the asterisks around bold, the brackets and target of a link. Fence marks are
    not here - a fenced block is literal text and its fences are part of what it
    says - so CodeMark is hidden only inside inline code, checked below. */
const hiddenMarks = new Set([
  "HeaderMark", "EmphasisMark", "StrikethroughMark", "LinkMark", "CodeMark", "URL",
])
const linkTargets = new Set(["Link", "Image"])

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

/** What to draw over. The visible ranges keep the work proportional to the pane
    rather than to the file, but a view that has not been measured yet reports
    none - and drawing nothing then would show the reader a frame of raw syntax
    before the first measurement lands. */
function rangesToDraw(view: EditorView): readonly { from: number; to: number }[] {
  if (view.visibleRanges.length > 0) return view.visibleRanges
  return [{ from: 0, to: view.state.doc.length }]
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

/** A setext heading's weight belongs to its words, not to the underline it is
    written with, and the node covers both lines. */
function styledTo(state: EditorState, name: string, from: number, to: number): number {
  if (!name.startsWith("SetextHeading")) return to
  return Math.min(to, state.doc.lineAt(from).to)
}

function decorations(view: EditorView): DecorationSet {
  // Collected and handed to Decoration.set to be sorted. A builder wants them in
  // order and they are not produced in one: a heading's own span is entered
  // before the hashes inside it, which start at the same offset.
  const found: Range<Decoration>[] = []
  const revealed = revealedLines(view.state)
  const tree = syntaxTree(view.state)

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
        if (blockDecorations(view, node, revealed, found) === false) return false

        // "[words]" with nothing after it is a link only if a reference
        // somewhere defines it, which the parser does not check - and "[[note]]"
        // is written by readers who have used Obsidian. Neither is drawn as a
        // link, so neither loses its brackets.
        if (node.name === "Link" && !node.node.getChild("URL")) return false

        // "[^1]: Ibid." reads to the parser as a link reference whose address is
        // "Ibid.". It is a footnote, which footnotes.ts draws; as a link its
        // colon went missing and its word became an address to follow.
        if (node.name === "LinkReference" && view.state.sliceDoc(node.from, node.from + 2) === "[^") return false

        // An address on its own, or in angle brackets, is a link too.
        if (node.name === "URL" && !linkTargets.has(node.node.parent?.name ?? "")) {
          found.push(marked.link.range(node.from, node.to))
          return
        }

        const line = headingLine[node.name]
        if (line) found.push(line.range(view.state.doc.lineAt(node.from).from))

        // A link's target is hidden off the caret's line, so it shows on hover.
        if (node.name === "Link") {
          const url = node.node.getChild("URL")
          if (url) {
            const title = view.state.sliceDoc(url.from, url.to)
            found.push(Decoration.mark({ class: "cm-md-link", attributes: { title } }).range(node.from, node.to))
            return
          }
        }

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
        if (node.name === "Escape") {
          if (!revealed.has(view.state.doc.lineAt(node.from).number)) found.push(hidden.range(node.from, node.from + 1))
          return
        }

        if (!hiddenMarks.has(node.name) || node.from === node.to) return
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
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = decorations(view)
      }

      update(update: ViewUpdate) {
        // Selection too: moving the caret onto a line reveals that line's syntax.
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = decorations(update.view)
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )
}
