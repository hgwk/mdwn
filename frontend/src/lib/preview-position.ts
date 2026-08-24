/** The formatted view always opened at the top. Measured in the running app on a
    three hundred paragraph document: the source pane came back at scrollTop 4020
    every time, and the preview came back at 0 - set it to 3000, switch to the
    source and back, and it is 0 again. One of the two views of the same document
    remembers where the reader was and the other forgets, and there are eleven
    thousand pixels between the top and where they had got to.

    A block index rather than a pixel offset, for the reason written next door in
    editor-position.ts: the pane may have been resized, or the sidebar opened,
    between the two visits, and then the same pixel is a different place. A block
    stays that block. Keyed on which open document this is, like the source
    position, so a reused path cannot inherit a place in a different document. */
export interface PreviewPosition {
  /** Index of the first block the reader had at the top of the pane. */
  blockIndex: number
  /** How many blocks the preview held when it was taken, so a document rewritten
      while the tab sat in the background is clamped rather than trusted. */
  blockCount: number
}

/** Matches positionLimit next door: a convenience, so bounded. */
export const previewPositionLimit = 64

const positions = new Map<number, PreviewPosition>()

function isIndex(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function rememberPreviewPosition(session: number, position: PreviewPosition): void {
  // Re-inserting moves the entry last, which makes the first key the least
  // recently left document.
  positions.delete(session)
  positions.set(session, position)
  while (positions.size > previewPositionLimit) {
    const oldest = positions.keys().next()
    if (oldest.done) return
    positions.delete(oldest.value)
  }
}

/** Anything that is not a plain index is refused outright: opening at the top is
    correct, and better than a guess. A document that lost blocks is clamped to
    its last one. */
export function recallPreviewPosition(session: number, blockCount: number): number | null {
  const position = positions.get(session)
  if (!position) return null
  if (!isIndex(position.blockIndex) || !isIndex(blockCount) || blockCount === 0) return null
  return Math.min(position.blockIndex, blockCount - 1)
}

export function forgetPreviewPositions(): void {
  positions.clear()
}
