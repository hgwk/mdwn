import type { EditorView } from "@codemirror/view"

/** What the reader had at the top of the pane, as a place in the text rather
    than a pixel count, so it survives the pane being resized between two visits
    and does not have to be applied before CodeMirror has measured anything.

    Asked by height rather than by coordinates. A coordinate probe has to pick an
    x as well, and both plausible choices are wrong: the scroller's own left edge
    is 96px outside the text, which answered with the top of the file, and one
    pixel inside the pane's top edge answered with the line above once the pane
    had been aligned, so each visit crept one line upwards.

    This reads geometry, so it is guarded: a pane detached or measured at zero has
    no answer to give, and CodeMirror says so by throwing. The caret's own line is
    the right thing to fall back on - it is where the reader was. */
export function topVisibleOffset(editor: EditorView): number {
  const caret = editor.state.selection.main.head
  try {
    const visible = editor.scrollDOM.getBoundingClientRect()
    return editor.lineBlockAtHeight(visible.top - editor.documentTop).from
  } catch {
    return caret
  }
}

/** Taken while the editor is alive, for the same reason the offset is: reading
    geometry after React has detached the subtree answers nothing, and CodeMirror
    says so by throwing. */
export function scrollSnapshotOf(editor: EditorView): unknown {
  try {
    return editor.scrollSnapshot()
  } catch {
    return null
  }
}
