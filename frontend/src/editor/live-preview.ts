import { syntaxTree } from "@codemirror/language"
import { type EditorState, type Extension, type Range } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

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

  for (const { from, to } of rangesToDraw(view)) {
    tree.iterate({
      from,
      to,
      enter: (node) => {
        // A fenced block is literal, including its fences and its language.
        if (node.name === "FencedCode" || node.name === "CodeBlock") return false

        const style = headingMark[node.name] ?? inlineMark[node.name]
        if (style) {
          const styleTo = styledTo(view.state, node.name, node.from, node.to)
          if (styleTo > node.from) found.push(style.range(node.from, styleTo))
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
