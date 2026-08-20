/** A tab that stays open promises the document is still there, and until now it
    only kept the text: coming back to a tab put the reader at the top of the file
    with the caret at offset 0, measured at scrollTop 5120 before the switch and 0
    after in a 600 line document. Losing the place is the visible half; the caret
    is the dangerous half, because the next keystroke lands at the start of the
    file rather than where the reader left off.

    A fresh editor per document is deliberate - it keeps one file's undo history
    and line separator out of another's - so the position is remembered beside it
    rather than by keeping the view alive. */
export interface EditorPosition {
  anchor: number
  head: number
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

const positions = new Map<string, EditorPosition>()

function isOffset(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function rememberEditorPosition(path: string, position: EditorPosition): void {
  // Re-inserting moves the entry to the end of the Map's iteration order, which
  // is what makes the first key the least recently left document.
  positions.delete(path)
  positions.set(path, position)
  while (positions.size > positionLimit) {
    const oldest = positions.keys().next()
    if (oldest.done) return
    positions.delete(oldest.value)
  }
}

/** The file on disk is the only copy, and anything may have rewritten it while
    the tab sat in the background. A caret past the end of the new text is an
    out-of-range position, which CodeMirror answers by throwing - so it is pulled
    back to the end instead. Anything that is not a plain offset is refused
    outright: opening at the top is correct, and better than a guess. */
export function recallEditorPosition(path: string, documentLength: number): EditorPosition | null {
  const position = positions.get(path)
  if (!position) return null
  if (!isOffset(position.anchor) || !isOffset(position.head) || position.head < position.anchor) return null
  if (!isOffset(position.topOffset)) return null
  if (!isOffset(documentLength)) return null

  return {
    anchor: Math.min(position.anchor, documentLength),
    head: Math.min(position.head, documentLength),
    topOffset: Math.min(position.topOffset, documentLength),
  }
}

export function forgetEditorPositions(): void {
  positions.clear()
}
