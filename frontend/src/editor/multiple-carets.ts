import { EditorState } from "@codemirror/state"
import { crosshairCursor, drawSelection, dropCursor, rectangularSelection } from "@codemirror/view"

/**
 * More than one caret, as Obsidian has: Cmd-click (Ctrl-click elsewhere) adds
 * one, Alt-drag draws a column of them, and Mod-D (already bound by the search
 * keymap) selects the next match of the word under the caret beside the
 * current one. Cmd-click on a link still follows the link.
 *
 * Without allowMultipleSelections every one of those collapsed to a single
 * caret: Mod-D silently did nothing past the first word. drawSelection is what
 * makes the extra carets visible, since the browser draws only one; it also
 * draws where a dragged piece of text will land.
 */
export const multipleCarets = [
  EditorState.allowMultipleSelections.of(true),
  drawSelection(),
  dropCursor(),
  rectangularSelection(),
  crosshairCursor(),
]
