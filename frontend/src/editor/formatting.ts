import { syntaxTree } from "@codemirror/language"
import { EditorSelection, type EditorState, type SelectionRange, type StateCommand } from "@codemirror/state"
import type { EditorView, KeyBinding } from "@codemirror/view"

import { toggleBold, toggleItalic } from "@/editor/emphasis"
import { codeSpanAt, insideCodeBlock } from "@/editor/in-code"
import { toggleHighlight, toggleInlineCode, toggleStrikethrough } from "@/editor/text-marks"
import { setHeading } from "@/editor/headings"
import { onceRead } from "@/editor/read-through"
import { toggleTask } from "@/editor/task-list"
import { copyFormatted } from "@/editor/copy-formatted"
import { pastePlain } from "@/editor/paste-plain"
import { formatShortcuts, type Shortcut } from "@/lib/shortcuts"

const address = /^(https?:\/\/|mailto:|www\.)\S+$/i

/** A link around the selection. Selected words become its text and the caret
 *  waits where the address goes; a selected address becomes its target and the
 *  caret waits on the text instead. With nothing selected it is the word or the
 *  address the caret is in; inside a link that has an address, that is selected. */
export const insertLink: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  dispatch(state.update(state.changeByRange((given) => {
    if (insideCodeBlock(state, given.from)) return { range: given }
    const url = given.empty ? linkAddress(state, given.head) : null
    if (url) return { range: url }
    const range = given.empty ? wordOrAddress(state, given) : given
    const selected = state.sliceDoc(range.from, range.to)
    if (address.test(selected)) {
      return {
        changes: { from: range.from, to: range.to, insert: `[](${selected})` },
        range: EditorSelection.cursor(range.from + 1),
      }
    }
    const insert = `[${selected}]()`
    // Counted in positions, not characters: a CRLF break is two of one and one
    // of the other, and the caret went one place too far for each.
    const length = state.toText(insert).length
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(range.from + length - 1 - (selected ? 0 : 2)),
    }
  }), { scrollIntoView: true, userEvent: "input.format" }))
  return true
}

/** The address of the link the caret is in. */
function linkAddress(state: EditorState, pos: number): SelectionRange | null {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node.parent; node = node.parent) {
    const url = node.name === "Link" && node.from < pos && pos < node.to && node.getChild("URL")
    if (url) return EditorSelection.range(url.from, url.to)
  }
  return null
}

function wordOrAddress(state: EditorState, caret: SelectionRange): SelectionRange {
  const code = codeSpanAt(state, caret.head)
  if (code) return EditorSelection.range(code.from, code.to)
  const node = syntaxTree(state).resolveInner(caret.head, -1)
  const around = node.name === "URL" ? EditorSelection.range(node.from, node.to) : state.wordAt(caret.head)
  return around && around.from < caret.head && caret.head < around.to ? around : caret
}

interface FormattingCommand extends Shortcut { run: (view: EditorView) => boolean }

/** What each command on the Format menu does. */
const runs: Record<string, FormattingCommand["run"]> = {
  bold: toggleBold, italic: toggleItalic, strikethrough: toggleStrikethrough, highlight: toggleHighlight,
  "inline-code": toggleInlineCode, link: insertLink, task: toggleTask, "body-text": setHeading(0),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((level) => [`heading-${level}`, setHeading(level)])),
}

/** Every formatting command with its name. The last two belong to Edit, a menu
 *  the system makes and nothing can be added to by name. */
export const formattingCommands: readonly FormattingCommand[] = [
  ...formatShortcuts.map((entry) => ({ ...entry, run: onceRead(runs[entry.command]) })),
  { command: "copy-formatted", label: "Copy formatted", key: "c", shift: true, run: copyFormatted },
  { command: "paste-plain", label: "Paste as plain text", key: "v", shift: true, run: pastePlain },
]

const withAKey = formattingCommands.filter((entry) => entry.key)

/** Ahead of the default keymap, which gives Mod-i to selecting the parent
 *  syntax node and Mod-l to selecting the line - neither what a Markdown writer
 *  pressing them means. Mod-l toggles a task, as it does in Obsidian. */
export const formattingKeymap: readonly KeyBinding[] = withAKey.map(
  ({ key, shift, alt, run }) => ({ key: `Mod-${alt ? "Alt-" : ""}${shift ? "Shift-" : ""}${key}`, run }),
)

/** The same chords for the guide a held modifier raises, the six headings as one. */
export const formattingShortcuts: readonly Shortcut[] = withAKey
  .filter((entry) => !/^heading-[2-6]$/.test(entry.command))
  .map((entry) => (entry.command === "heading-1" ? { ...entry, label: "Heading 1 to 6", key: "1–6" } : entry))
