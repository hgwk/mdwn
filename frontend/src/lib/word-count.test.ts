import { describe, expect, it } from "vitest"

import { countInPieces, countText } from "@/lib/word-count"

describe("counting a document", () => {
  it("counts words between spaces and leaves Markdown's marks out", () => {
    expect(countText("## A heading\n\n- [ ] buy **milk**\n").words).toBe(4)
  })

  it("counts a Korean phrase by its spaced units", () => {
    expect(countText("한국어 문장이 섞인 문단입니다.").words).toBe(4)
  })

  it("counts each character of a script written without spaces", () => {
    expect(countText("日本語").words).toBe(3)
  })

  it("counts characters without line breaks, and an emoji as one", () => {
    expect(countText("ab\r\nc 😀").characters).toBe(5)
  })

  it("comes to the same in pieces, whatever a piece ends at", () => {
    const text = "one two 日本語 한국어 문장 😀 end\r\nnext\n\n".repeat(20) + "x".repeat(50) + " last"
    for (let size = 1; size < 60; size += 1) {
      let pieces = 0
      let step
      for (const counting = countInPieces(text, size); !(step = counting.next()).done;) pieces += 1
      expect(step.value).toEqual(countText(text))
      expect(pieces).toBeGreaterThan(5)
    }
  })

  it("counts nothing in an empty document", () => {
    expect(countText("")).toEqual({ words: 0, characters: 0 })
  })
})
