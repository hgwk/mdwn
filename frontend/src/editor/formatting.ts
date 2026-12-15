import { EditorSelection, type EditorState, type StateCommand } from "@codemirror/state"
import { type KeyBinding } from "@codemirror/view"

import { withoutTrailingBreak } from "@/editor/selected-lines"
import { toggleTask } from "@/editor/task-list"
import { copyFormatted } from "@/editor/copy-formatted"
import { pastePlain } from "@/editor/paste-plain"

/** The formatting a writer reaches for by hand: bold, italic and a link, each a
 *  plain edit of the text they asked for. Nothing here touches a byte outside the
 *  selection and the markers either side of it.
 *
 *  Bold and italic share one asterisk run: two are bold, one is italic, three are
 *  both. Toggling counts the run on each side, so italicising bold text adds one
 *  asterisk rather than taking one of bold's away. */
export const toggleBold: StateCommand = (target) => toggleEmphasis(target, 2)
export const toggleItalic: StateCommand = (target) => toggleEmphasis(target, 1)

function toggleEmphasis({ state, dispatch }: Parameters<StateCommand>[0], weight: 1 | 2): boolean {
  if (state.readOnly) return false
  const marker = "*".repeat(weight)
  const has = (run: number) => (weight === 2 ? run >= 2 : run % 2 === 1)
  dispatch(state.update(state.changeByRange((selected) => {
    const range = withoutTrailingBreak(state, selected)
    if (range.from === range.to) {
      return {
        changes: { from: range.from, insert: marker + marker },
        range: EditorSelection.cursor(range.from + weight),
      }
    }
    // The selection may hold its own markers, or sit just inside them.
    const inside = Math.min(runAt(state, range.from, 1, range.to), runAt(state, range.to, -1, range.from))
    if (has(inside) && range.to - range.from > 2 * inside) {
      return {
        changes: [{ from: range.from, to: range.from + weight }, { from: range.to - weight, to: range.to }],
        range: EditorSelection.range(range.from, range.to - 2 * weight),
      }
    }
    const outside = Math.min(runAt(state, range.from, -1, 0), runAt(state, range.to, 1, state.doc.length))
    if (has(outside)) {
      return {
        changes: [{ from: range.from - weight, to: range.from }, { from: range.to, to: range.to + weight }],
        range: EditorSelection.range(range.from - weight, range.to - weight),
      }
    }
    return {
      changes: [{ from: range.from, insert: marker }, { from: range.to, insert: marker }],
      range: EditorSelection.range(range.from + weight, range.to + weight),
    }
  }), { scrollIntoView: true, userEvent: "input.format" }))
  return true
}

/** How many asterisks run from pos in the given direction, stopping at limit. */
function runAt(state: EditorState, pos: number, step: 1 | -1, limit: number): number {
  let count = 0
  let at = step === 1 ? pos : pos - 1
  while (count < 3 && (step === 1 ? at < limit : at >= limit) && state.sliceDoc(at, at + 1) === "*") {
    count += 1
    at += step
  }
  return count
}

const address = /^(https?:\/\/|mailto:|www\.)\S+$/i

/** A link around the selection. Selected words become its text and the caret
 *  waits where the address goes; a selected address becomes its target and the
 *  caret waits on the text instead. */
export const insertLink: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  dispatch(state.update(state.changeByRange((range) => {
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

/** Ahead of the default keymap, which gives Mod-i to selecting the parent
 *  syntax node and Mod-l to selecting the line - neither what a Markdown writer
 *  pressing them means. Mod-l toggles a task, as it does in Obsidian. */
const formatting = [
  { command: "bold", label: "Bold", key: "b", shift: false, run: toggleBold },
  { command: "italic", label: "Italic", key: "i", shift: false, run: toggleItalic },
  { command: "link", label: "Link", key: "k", shift: false, run: insertLink },
  { command: "task", label: "Task", key: "l", shift: false, run: toggleTask },
  { command: "copy-formatted", label: "Copy formatted", key: "c", shift: true, run: copyFormatted },
  { command: "paste-plain", label: "Paste as plain text", key: "v", shift: true, run: pastePlain },
] as const

export const formattingKeymap: readonly KeyBinding[] = formatting.map(
  ({ key, shift, run }) => ({ key: `Mod-${shift ? "Shift-" : ""}${key}`, run }),
)

/** Every editor command with its name, for the command palette. */
export const editorFormattingCommands = formatting.map(({ command, label, key, shift, run }) => ({ command, label, key, shift, run }))

/** The same chords for the guide a held modifier raises, read from the table the
    keymap is built from so the two cannot drift. */
export const formattingShortcuts = formatting.map(
  ({ command, label, key, shift }) => ({ command, label, key, shift }),
)
