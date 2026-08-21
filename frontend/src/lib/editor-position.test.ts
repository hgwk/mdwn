import { beforeEach, describe, expect, it } from "vitest"

import {
  forgetEditorPositions,
  positionLimit,
  recallEditorPosition,
  rememberEditorPosition,
} from "@/lib/editor-position"

/** Keyed on which open document this is - the session number - and not on its
    path. A path is reused: closing a tab and creating a different file with the
    same name would have opened that new document at the caret left in the old
    one, and the next keystroke would land there. A session number is given out
    once, follows a rename, and is dropped when the tab closes. */
describe("where the reader was in a document", () => {
  beforeEach(forgetEditorPositions)

  it("has nothing to say about a document it has not seen", () => {
    expect(recallEditorPosition(1, 100)).toBeNull()
  })

  it("gives back the caret and the scroll it was told", () => {
    rememberEditorPosition(1, { anchor: 40, head: 52, topOffset: 90, scroll: null, documentLength: 100 })

    expect(recallEditorPosition(1, 100)).toMatchObject({ anchor: 40, head: 52, topOffset: 90 })
  })

  it("preserves a selection made backwards", () => {
    rememberEditorPosition(1, { anchor: 52, head: 40, topOffset: 20, scroll: null, documentLength: 100 })

    expect(recallEditorPosition(1, 100)).toMatchObject({ anchor: 52, head: 40, topOffset: 20 })
  })

  /** The line offset alone cannot say where inside a soft-wrapped line the reader
      was, and Markdown prose is written as one long line per paragraph. Measured
      in the app on a single 40000 character line: the caret came back at 13986
      and the pane at the top of the document, so the caret was offscreen and the
      next keystroke would land somewhere the reader could not see. CodeMirror's
      own scroll snapshot knows about wrapping, so it is carried alongside and
      preferred - but only for the document it was taken from. */
  it("hands back the editor's own scroll snapshot for the document it was taken from", () => {
    const snapshot = { opaque: "effect" }
    rememberEditorPosition(1, { anchor: 40, head: 52, topOffset: 90, scroll: snapshot, documentLength: 100 })

    expect(recallEditorPosition(1, 100)?.scroll).toBe(snapshot)
  })

  it("refuses the snapshot when the document is no longer the length it was measured at", () => {
    const snapshot = { opaque: "effect" }
    rememberEditorPosition(1, { anchor: 40, head: 52, topOffset: 90, scroll: snapshot, documentLength: 100 })

    const recalled = recallEditorPosition(1, 60)

    expect(recalled?.scroll).toBeNull()
    expect(recalled?.topOffset).toBe(60)
  })

  it("keeps documents apart", () => {
    rememberEditorPosition(1, { anchor: 10, head: 10, topOffset: 100, scroll: null, documentLength: 100 })
    rememberEditorPosition(2, { anchor: 20, head: 20, topOffset: 200, scroll: null, documentLength: 100 })

    expect(recallEditorPosition(1, 100)?.anchor).toBe(10)
    expect(recallEditorPosition(2, 100)?.anchor).toBe(20)
  })

  /** The file on disk is the only copy and anything may have rewritten it while
      the tab sat in the background. A caret past the end of the shorter text is
      an out-of-range position, which CodeMirror rejects by throwing - taking the
      whole editor down with it. The line to scroll to is an offset for the same
      reason: what the reader saw is a place in the text, not a pixel count, so
      it survives a window resized between the two visits. */
  it("pulls a caret past the end of a shortened document back to the end", () => {
    rememberEditorPosition(1, { anchor: 5000, head: 5200, topOffset: 4800, scroll: null, documentLength: 6000 })

    expect(recallEditorPosition(1, 12)).toMatchObject({ anchor: 12, head: 12, topOffset: 12 })
  })

  it("refuses a position it cannot trust rather than passing on a number", () => {
    rememberEditorPosition(11, { anchor: -1, head: 4, topOffset: 10, scroll: null, documentLength: 100 })
    rememberEditorPosition(12, { anchor: 9, head: -4, topOffset: 10, scroll: null, documentLength: 100 })
    rememberEditorPosition(13, { anchor: 1.5, head: 4, topOffset: 10, scroll: null, documentLength: 100 })
    rememberEditorPosition(14, { anchor: 1, head: 4, topOffset: 2.5, scroll: null, documentLength: 100 })

    expect(recallEditorPosition(11, 100)).toBeNull()
    expect(recallEditorPosition(12, 100)).toBeNull()
    expect(recallEditorPosition(13, 100)).toBeNull()
    expect(recallEditorPosition(14, 100)).toBeNull()
  })

  /** A workspace can be walked for a whole session. This is a convenience, not a
      record, so it must not grow without a bound - and the documents worth
      remembering are the ones just left. */
  it("forgets the least recently left document once it is full", () => {
    for (let index = 0; index < positionLimit + 1; index += 1) {
      rememberEditorPosition(index, { anchor: index, head: index, topOffset: index, scroll: null, documentLength: 10_000 })
    }

    expect(recallEditorPosition(0, 10_000)).toBeNull()
    expect(recallEditorPosition(1, 10_000)?.anchor).toBe(1)
    expect(recallEditorPosition(positionLimit, 10_000)?.anchor).toBe(positionLimit)
  })

  it("counts a document as recently left when it is left again", () => {
    for (let index = 0; index < positionLimit; index += 1) {
      rememberEditorPosition(index, { anchor: index, head: index, topOffset: index, scroll: null, documentLength: 10_000 })
    }
    rememberEditorPosition(0, { anchor: 7, head: 7, topOffset: 7, scroll: null, documentLength: 10_000 })
    rememberEditorPosition(9999, { anchor: 1, head: 1, topOffset: 1, scroll: null, documentLength: 10_000 })

    expect(recallEditorPosition(0, 10_000)?.anchor).toBe(7)
    expect(recallEditorPosition(1, 10_000)).toBeNull()
  })
})
