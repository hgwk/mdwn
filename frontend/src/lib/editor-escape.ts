import type { EditorView } from "@codemirror/view"

import { placeCaret } from "@/editor/placed-caret"

/** indentWithTab is what a Markdown writer wants from Tab, and it is also a
    keyboard trap: Tab indents and Shift+Tab dedents, so neither moves focus.
    Measured in the app - three presses of Tab put six spaces in the document and
    focus never left the editor, and Escape did nothing, so a reader who arrived
    here by keyboard could reach neither the tab bar above nor the sidebar beside
    it nor the footer below. Escape is the documented way out of a trap like this.

    Where to go is not guessed: the panel holding this editor already names its
    own tab, because that is how the tab and its panel are related for a screen
    reader. If there is no such tab - the editor rendered on its own - Escape
    declines rather than dropping focus onto the body, which is its own dead end. */
export function leaveEditor(editor: EditorView): boolean {
  const panel = editor.dom.closest("[role=tabpanel]")
  const labelledBy = panel?.getAttribute("aria-labelledby")
  const tab = labelledBy ? document.getElementById(labelledBy) : null
  if (!tab) return false
  editor.dispatch({ effects: placeCaret.of(false) })
  tab.focus()
  return true
}
