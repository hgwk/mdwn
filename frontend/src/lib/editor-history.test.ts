import { EditorState } from "@codemirror/state"
import { afterEach, describe, expect, it } from "vitest"

import { forgetHistories, keepHistory, recallHistory } from "@/lib/editor-history"

const state = EditorState.create()

describe("a kept undo history", () => {
  afterEach(forgetHistories)

  it("comes back for the same text read the same way, once", () => {
    keepHistory(1, "a\nb\n", "\n", state)

    expect(recallHistory(1, "a\nb\n", "\n")).toBe(state)
    expect(recallHistory(1, "a\nb\n", "\n")).toBeNull()
  })

  /** A mixed-ending file's edits can flip which ending is most common: the
      same bytes read with the other separator are a document of another
      length, which the kept history and selection would point past. */
  it("does not come back for the same text read with another separator", () => {
    keepHistory(1, "a\r\nb\n", "\r\n", state)

    expect(recallHistory(1, "a\r\nb\n", "\n")).toBeNull()
  })
})
