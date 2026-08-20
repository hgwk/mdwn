import { beforeEach, describe, expect, it } from "vitest"

import {
  forgetEditorPositions,
  positionLimit,
  recallEditorPosition,
  rememberEditorPosition,
} from "@/lib/editor-position"

describe("where the reader was in a document", () => {
  beforeEach(forgetEditorPositions)

  it("has nothing to say about a document it has not seen", () => {
    expect(recallEditorPosition("/w/note.md", 100)).toBeNull()
  })

  it("gives back the caret and the scroll it was told", () => {
    rememberEditorPosition("/w/note.md", { anchor: 40, head: 52, topOffset: 90 })

    expect(recallEditorPosition("/w/note.md", 100)).toEqual({ anchor: 40, head: 52, topOffset: 90 })
  })

  it("keeps documents apart", () => {
    rememberEditorPosition("/w/a.md", { anchor: 10, head: 10, topOffset: 100 })
    rememberEditorPosition("/w/b.md", { anchor: 20, head: 20, topOffset: 200 })

    expect(recallEditorPosition("/w/a.md", 100)?.anchor).toBe(10)
    expect(recallEditorPosition("/w/b.md", 100)?.anchor).toBe(20)
  })

  /** The file on disk is the only copy and anything may have rewritten it while
      the tab sat in the background. A caret past the end of the shorter text is
      an out-of-range position, which CodeMirror rejects by throwing - taking the
      whole editor down with it. The line to scroll to is an offset for the same
      reason: what the reader saw is a place in the text, not a pixel count, so
      it survives a window resized between the two visits. */
  it("pulls a caret past the end of a shortened document back to the end", () => {
    rememberEditorPosition("/w/note.md", { anchor: 5000, head: 5200, topOffset: 4800 })

    expect(recallEditorPosition("/w/note.md", 12)).toEqual({ anchor: 12, head: 12, topOffset: 12 })
  })

  it("refuses a position it cannot trust rather than passing on a number", () => {
    rememberEditorPosition("/w/negative.md", { anchor: -1, head: 4, topOffset: 10 })
    rememberEditorPosition("/w/unordered.md", { anchor: 9, head: 4, topOffset: 10 })
    rememberEditorPosition("/w/fractional.md", { anchor: 1.5, head: 4, topOffset: 10 })
    rememberEditorPosition("/w/fractional-top.md", { anchor: 1, head: 4, topOffset: 2.5 })

    expect(recallEditorPosition("/w/negative.md", 100)).toBeNull()
    expect(recallEditorPosition("/w/unordered.md", 100)).toBeNull()
    expect(recallEditorPosition("/w/fractional.md", 100)).toBeNull()
    expect(recallEditorPosition("/w/fractional-top.md", 100)).toBeNull()
  })

  /** A workspace can be walked for a whole session. This is a convenience, not a
      record, so it must not grow without a bound - and the documents worth
      remembering are the ones just left. */
  it("forgets the least recently left document once it is full", () => {
    for (let index = 0; index < positionLimit + 1; index += 1) {
      rememberEditorPosition(`/w/${index}.md`, { anchor: index, head: index, topOffset: index })
    }

    expect(recallEditorPosition("/w/0.md", 10_000)).toBeNull()
    expect(recallEditorPosition("/w/1.md", 10_000)?.anchor).toBe(1)
    expect(recallEditorPosition(`/w/${positionLimit}.md`, 10_000)?.anchor).toBe(positionLimit)
  })

  it("counts a document as recently left when it is left again", () => {
    for (let index = 0; index < positionLimit; index += 1) {
      rememberEditorPosition(`/w/${index}.md`, { anchor: index, head: index, topOffset: index })
    }
    rememberEditorPosition("/w/0.md", { anchor: 7, head: 7, topOffset: 7 })
    rememberEditorPosition("/w/new.md", { anchor: 1, head: 1, topOffset: 1 })

    expect(recallEditorPosition("/w/0.md", 10_000)?.anchor).toBe(7)
    expect(recallEditorPosition("/w/1.md", 10_000)).toBeNull()
  })
})
