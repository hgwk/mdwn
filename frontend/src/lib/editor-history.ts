import type { EditorState } from "@codemirror/state"

/**
 * Each open document's undo history, kept while its tab is in the background,
 * as Obsidian keeps it. The editor is built afresh for each visit - which keeps
 * one file's history out of another's - so switching away and back used to
 * leave Cmd-Z with nothing to undo.
 *
 * Kept with the text it belongs to, and given back only to that same text: a
 * document that changed while away (on disk, or "use the version on disk")
 * starts a new history, because the old edits applied to text no longer there.
 * Keyed on the open document's session number, like the remembered position.
 */

interface KeptHistory {
  text: string
  /** The line separator the editor read the text with. A mixed-ending file's
      edits can flip which ending is most common, and the same text read with
      the other separator is a document of another length: its history and
      selection would point past its end. */
  separator: string
  state: EditorState
}

/** A few tabs' worth: each entry holds the document's text. */
const historyLimit = 16
const kept = new Map<number, KeptHistory>()

export function keepHistory(session: number, text: string, separator: string, state: EditorState) {
  kept.delete(session)
  kept.set(session, { text, separator, state })
  while (kept.size > historyLimit) kept.delete(kept.keys().next().value!)
}

/** The document's text as its editor last held it. */
export function lastSeen(session: number): string | undefined {
  return kept.get(session)?.text
}

/** The kept state for this document, if its text is still exactly this and
    would be read with the same separator. */
export function recallHistory(session: number, text: string, separator: string): EditorState | null {
  const entry = kept.get(session)
  if (!entry) return null
  kept.delete(session)
  return entry.text === text && entry.separator === separator ? entry.state : null
}

/** What is kept of one document, dropped, as its tab closes: it comes back as
    another open document, under a number of its own. */
export function forgetHistory(session: number) {
  kept.delete(session)
}

/** Everything kept, dropped, as another folder is opened: its tabs do not come
    back under their session numbers, and an editor's state holds on to the
    listing of the folder it was in. */
export function forgetHistories() {
  kept.clear()
}
