import { beforeEach, describe, expect, it } from "vitest"

import {
  forgetPreviewPositions, previewPositionLimit, recallPreviewPosition, rememberPreviewPosition,
} from "@/lib/preview-position"

describe("where the formatted view was left", () => {
  beforeEach(forgetPreviewPositions)

  it("gives back the block the reader had at the top", () => {
    rememberPreviewPosition(1, { blockIndex: 42, blockCount: 300 })

    expect(recallPreviewPosition(1, 300)).toBe(42)
  })

  it("knows nothing about a document it has not seen", () => {
    expect(recallPreviewPosition(9, 300)).toBeNull()
  })

  // The file on disk is the only copy and anything may have rewritten it while
  // the tab sat in the background.
  it("clamps a block that the document no longer has", () => {
    rememberPreviewPosition(1, { blockIndex: 280, blockCount: 300 })

    expect(recallPreviewPosition(1, 12)).toBe(11)
  })

  it("opens at the top rather than guessing, for a document with no blocks", () => {
    rememberPreviewPosition(1, { blockIndex: 4, blockCount: 300 })

    expect(recallPreviewPosition(1, 0)).toBeNull()
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuses %s as a block index", (bad) => {
    rememberPreviewPosition(1, { blockIndex: bad, blockCount: 300 })

    expect(recallPreviewPosition(1, 300)).toBeNull()
  })

  // Keyed on the open document, never on its path: closing a tab and creating a
  // different file at the same name must not inherit the old place.
  it("keeps one document's place out of another's", () => {
    rememberPreviewPosition(1, { blockIndex: 42, blockCount: 300 })
    rememberPreviewPosition(2, { blockIndex: 7, blockCount: 300 })

    expect(recallPreviewPosition(1, 300)).toBe(42)
    expect(recallPreviewPosition(2, 300)).toBe(7)
  })

  it("forgets the least recently left document past the limit", () => {
    for (let session = 1; session <= previewPositionLimit + 1; session += 1) {
      rememberPreviewPosition(session, { blockIndex: session, blockCount: 300 })
    }

    expect(recallPreviewPosition(1, 300)).toBeNull()
    expect(recallPreviewPosition(2, 300)).toBe(2)
    expect(recallPreviewPosition(previewPositionLimit + 1, 300)).toBe(previewPositionLimit + 1)
  })
})
