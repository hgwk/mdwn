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
  json: unknown
}

/** A few tabs' worth: each entry holds the document's text. */
const historyLimit = 16
const kept = new Map<number, KeptHistory>()

export function keepHistory(session: number, text: string, separator: string, json: unknown) {
  kept.delete(session)
  kept.set(session, { text, separator, json })
  while (kept.size > historyLimit) kept.delete(kept.keys().next().value!)
}

/** The kept state for this document, if its text is still exactly this and
    would be read with the same separator. */
export function recallHistory(session: number, text: string, separator: string): unknown {
  const entry = kept.get(session)
  if (!entry) return null
  kept.delete(session)
  return entry.text === text && entry.separator === separator ? entry.json : null
}

/** Everything kept, dropped: for tests, which reuse session numbers the app
    never would. */
export function forgetHistories() {
  kept.clear()
}
