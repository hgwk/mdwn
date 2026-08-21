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

/** The blank between a heading's hashes and its words belongs to the syntax, not
    to the heading. Left behind it indented every heading by one character, which
    read as a heading nudged out of the column - measured in the app at 9px
    against the body text beside it. */
function hiddenTo(state: EditorState, name: string, to: number): number {
  if (name !== "HeaderMark") return to
  let end = to
  const line = state.doc.lineAt(to)
  while (end < line.to && (state.doc.sliceString(end, end + 1) === " " || state.doc.sliceString(end, end + 1) === "\t")) {
    end += 1
  }
  return end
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
        if (style && node.to > node.from) found.push(style.range(node.from, node.to))

        if (!hiddenMarks.has(node.name) || node.from === node.to) return
        // Inline code keeps its backticks out of the way; a fence's would be part
        // of the text, but a fence never reaches here.
        if (node.name === "CodeMark" && node.node.parent?.name !== "InlineCode") return
        if (revealed.has(view.state.doc.lineAt(node.from).number)) return
        found.push(hidden.range(node.from, hiddenTo(view.state, node.name, node.to)))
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
