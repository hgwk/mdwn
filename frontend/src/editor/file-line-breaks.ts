import { type EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { withLineBreaksOf } from "@/lib/line-breaks"

/** Line breaks in pasted text, written the way the rest of the file writes them.
 *
 *  Pinning the separator has a consequence at this end: CodeMirror then splits on
 *  only that string, so the line breaks inside a paste are not line breaks at all.
 *  Measured in the running app, pasting three newline-separated lines into a CRLF
 *  document - the editor showed one line reading "one␤two␤three" with two
 *  special-character placeholders, and the file went from 3 CRLF and no lone
 *  newline to 3 CRLF and 2 lone newlines. Arrow keys, Home and End treated the
 *  three lines as one. The same happens the other way round: a CRLF paste left
 *  stray carriage returns inside a newline file.
 *
 *  Text the reader is inserting is theirs to write the file's way, and no byte
 *  already on disk is touched by this - the fidelity the tests guard is about what
 *  opening and saving do to content that is already there.
 *
 *  Dropped text comes the same way and needed the same conversion: measured in
 *  the running app before this, dropping three newline-separated lines into a
 *  CRLF document put two lone newlines on disk and showed one line of
 *  placeholders, exactly as the paste did.
 */
export const arrivingTextKeepsTheFilesLineBreaks = EditorView.domEventHandlers({
  paste(event, view) {
    // A dom event handler runs whether or not the editor is editable, and this
    // pane is made read-only while an unsaved-changes prompt is being resolved.
    // CodeMirror's own paste honours that; taking the paste over had to take
    // that with it, and did not until a test asked.
    if (view.state.readOnly) return false
    const arriving = event.clipboardData?.getData("text/plain")
    const written = arrivingText(arriving, view)
    if (written === null) return false
    event.preventDefault()
    view.dispatch(view.state.replaceSelection(written), { scrollIntoView: true })
    return true
  },
  // The same text arriving by a different door, and it needed a different
  // question. An earlier version of this asked posAtCoords(coords) and bailed on
  // null every time, so it was inert: measured in the running app, a drop at
  // (558, 210) - well inside a content box spanning x 322 to 1154 and y 52 to 759
  // - answered null, because precise resolution fails where there is no character
  // under the point, which is the blank space to the right of a line where people
  // drop. The same coordinates answered 22, the end of the document, when asked
  // for the nearest position instead.
  drop(event, view) {
    if (view.state.readOnly) return false
    const written = arrivingText(event.dataTransfer?.getData("text/plain"), view)
    if (written === null) return false
    // The nearest position, not an exact one: see the note above.
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY }, false)
    // The inserted text as CodeMirror counts it. A line break is one position in
    // a document however many characters the separator takes, so "one\r\ntwo" is
    // 8 characters and 7 positions: computing the caret from the string's own
    // length put it one past the end of the document and the dispatch threw
    // "Selection points outside of document" - silently, inside a dom event
    // handler, so the drop simply did nothing. Paste never met this because
    // replaceSelection works the caret out itself.
    const insert = view.state.toText(written)
    event.preventDefault()
    view.dispatch({
      changes: { from: at, to: at, insert },
      selection: { anchor: at + insert.length },
      scrollIntoView: true,
    })
    return true
  },
})

/** The text to insert, or null when there is nothing to do and the event belongs
    to CodeMirror after all. */
function arrivingText(arriving: string | undefined, view: EditorView): string | null {
  if (!arriving) return null
  const written = withLineBreaksOf(arriving, view.state.lineBreak)
  return written === arriving ? null : written
}

/** CodeMirror splits a document on any of \n, \r\n and \r and rejoins it with
    \n, so a file authored on Windows came back out of the editor with every line
    ending changed. Autosave then wrote that back: opening such a file rewrote it,
    with no edit and no prompt. Pinning the separator to the one the file uses
    makes the round trip exact - CodeMirror then splits on only that string, so any
    other stray carriage return survives as a literal character inside its line -
    and a newline the user types matches the rest of the file. The facet governs
    only how the text is split, so reading it back has to name the separator too:
    Text.toString() always rejoins with \n. */
export function documentText(state: EditorState): string {
  return state.doc.sliceString(0, state.doc.length, state.lineBreak)
}
