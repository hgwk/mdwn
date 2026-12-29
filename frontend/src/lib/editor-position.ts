/** A tab that stays open promises the document is still there, and until now it
    only kept the text: coming back to a tab put the reader at the top of the file
    with the caret at offset 0, measured at scrollTop 5120 before the switch and 0
    after in a 600 line document. Losing the place is the visible half; the caret
    is the dangerous half, because the next keystroke lands at the start of the
    file rather than where the reader left off.

    A fresh editor per document is deliberate - it keeps one file's undo history
    and line separator out of another's - so the position is remembered beside it
    rather than by keeping the view alive.

    Keyed on which open document this is, never on its path. Paths are reused:
    closing a tab and creating a different file with the same name opened that new
    document at the caret left in the old one, and the next keystroke would have
    landed there. Measured in the app - a three line note created at the path of a
    200 paragraph one came up with the caret at its end. Nor is the file's own
    identity the key: an atomic save renames a new file into place, so identity
    changes every time the document is written. A session number is given out
    once, follows the document through a rename, and is gone when the tab
    closes. */
export interface EditorPosition {
  anchor: number
  head: number
  /** CodeMirror's own scroll snapshot, which knows about soft wrapping, or null.

      The offset below cannot say where inside a wrapped line the reader was, and
      Markdown prose is written as one long line per paragraph. Measured in the
      app on a document that is a single 40000 character line: the caret came back
      at 13986 and the pane at the top of the file, so the caret sat offscreen and
      the next keystroke would have landed somewhere the reader could not see.

      Preferred when it applies, and it only applies to the document it was taken
      from - hence documentLength. Anything else falls back to the offset, which
      is a plain number that can be checked and clamped. */
  scroll: unknown
  /** The document's length when the snapshot was taken, so a document that
      changed while the tab sat in the background is not restored from a snapshot
      that no longer describes it. */
  documentLength: number
  /** The document offset of the line the reader had at the top of the pane.

      A pixel scroll offset was the obvious thing to keep and the wrong one. It
      cannot be applied at the moment the view is built - CodeMirror has not
      measured its height yet, so the assignment is clamped to 0 and the reader
      lands on line 1 with the caret restored 110 lines below, seeing one place
      and typing in another. It is also wrong on its own terms: the pane may have
      been resized, or the sidebar opened, between the two visits, and then the
      same pixel is a different line. A place in the text stays that place, and
      CodeMirror scrolls to it through its own measure cycle. */
  topOffset: number
}

/** Enough for any session's worth of tabs, and bounded because this is a
    convenience rather than a record. */
export const positionLimit = 64

const positions = new Map<number, EditorPosition>()
const listeners = new Set<() => void>()

/** Called whenever a place is recorded, for whoever keeps it past this run. */
export function onEditorPosition(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The place as it was recorded, not yet checked against any text. */
export const editorPositionOf = (session: number) => positions.get(session)

function isOffset(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function rememberEditorPosition(session: number, position: EditorPosition): void {
  // Re-inserting moves the entry to the end of the Map's iteration order, which
  // is what makes the first key the least recently left document.
  positions.delete(session)
  positions.set(session, position)
  while (positions.size > positionLimit) {
    const oldest = positions.keys().next()
    if (oldest.done) break
    positions.delete(oldest.value)
  }
  for (const listener of listeners) listener()
}

/** The file on disk is the only copy, and anything may have rewritten it while
    the tab sat in the background. A caret past the end of the new text is an
    out-of-range position, which CodeMirror answers by throwing - so it is pulled
    back to the end instead. Anything that is not a plain offset is refused
    outright: opening at the top is correct, and better than a guess. */
export function recallEditorPosition(session: number, documentLength: number): EditorPosition | null {
  const position = positions.get(session)
  if (!position) return null
  // A selection can be made backwards: CodeMirror keeps the fixed end in
  // anchor and the moving end in head, so head < anchor is valid state rather
  // than a corrupt range.
  if (!isOffset(position.anchor) || !isOffset(position.head)) return null
  if (!isOffset(position.topOffset)) return null
  if (!isOffset(documentLength)) return null

  return {
    anchor: Math.min(position.anchor, documentLength),
    head: Math.min(position.head, documentLength),
    topOffset: Math.min(position.topOffset, documentLength),
    scroll: position.documentLength === documentLength ? position.scroll : null,
    documentLength,
  }
}

export function forgetEditorPositions(): void {
  positions.clear()
}
