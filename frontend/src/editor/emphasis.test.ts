// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { pressing } from "@/editor/key-press.test-support"

describe("Bold and italic at a caret", () => {
  it("takes back the pair it has just put in", () => {
    expect(pressing("say |", "Mod-b", "Mod-b")).toBe("say |")
    expect(pressing("say |", "Mod-i", "Mod-i")).toBe("say |")
    expect(pressing("say |", "Mod-b", "Mod-i", "Mod-i", "Mod-b")).toBe("say |")
  })

  it("steps past the closing marks at the end of the bold words", () => {
    expect(pressing("say **this|**", "Mod-b")).toBe("say **this**|")
    expect(pressing("say **this |**", "Mod-b")).toBe("say **this **|")
    expect(pressing("say *this|* now", "Mod-i")).toBe("say *this*| now")
    expect(pressing("* one *this|*", "Mod-i")).toBe("* one *this*|")
  })

  it("does not step into bold words that only begin at the caret", () => {
    expect(pressing("**a** |**b**", "Mod-b")).not.toBe("**a** **|b**")
  })

  it("makes the word around the caret bold, and plain again", () => {
    expect(pressing("wo|rd here", "Mod-b")).toBe("**wo|rd** here")
    expect(pressing("**wo|rd** here", "Mod-b")).toBe("wo|rd here")
    expect(pressing("안녕|하세요 반가워요", "Mod-b")).toBe("**안녕|하세요** 반가워요")
    expect(pressing("wo|rd", "Mod-b", "Mod-i")).toBe("***wo|rd***")
    expect(pressing("***wo|rd***", "Mod-b")).toBe("*wo|rd*")
  })

  it("makes bold words plain from anywhere inside them", () => {
    expect(pressing("**two wo|rds** x", "Mod-b")).toBe("two wo|rds x")
    expect(pressing("**two ‹words› here** x", "Mod-b")).toBe("two ‹words› here x")
  })

  it("knows emphasis written with underscores", () => {
    expect(pressing("__‹bold›__ x", "Mod-b")).toBe("‹bold› x")
    expect(pressing("_i|t_ x", "Mod-i")).toBe("i|t x")
  })
})

describe("Bold over more than words", () => {
  it("leaves the spaces at the ends of a selection outside the marks", () => {
    expect(pressing("‹word ›here", "Mod-b")).toBe("**‹word›** here")
  })

  it("marks the text of each line, not its list dash, number, task box, quote or hashes", () => {
    expect(pressing("‹- one\n- two›", "Mod-b")).toBe("- ‹**one**\n- **two**›")
    expect(pressing("‹1. one\n2. [ ] two\n\n> three›", "Mod-b")).toBe("1. ‹**one**\n2. [ ] **two**\n\n> **three**›")
    expect(pressing("‹## Head›", "Mod-b")).toBe("## **‹Head›**")
  })

  it("takes the marks from every line when all have them, and completes them when some do", () => {
    expect(pressing("‹- one\n- two›", "Mod-b", "Mod-b")).toBe("- ‹one\n- two›")
    expect(pressing("‹- **one**\n- two›", "Mod-b")).toBe("- ‹**one**\n- **two**›")
  })

  it("does nothing to a selection of nothing but spaces", () => {
    expect(pressing("a‹  ›b", "Mod-b")).toBe("a‹  ›b")
  })
})

describe("A link at a caret", () => {
  it("takes the word around the caret as its text", () => {
    expect(pressing("wo|rd here", "Mod-k")).toBe("[word](|) here")
  })

  it("selects the address of the link the caret is already in", () => {
    expect(pressing("see [te|xt](a.md) now", "Mod-k")).toBe("see [text](‹a.md›) now")
  })
})

/** Inside code a mark is a character of the code, not formatting. */
describe("Bold and links in code", () => {
  it("marks the whole code span from a word inside it", () => {
    expect(pressing("run `npm te|st` now", "Mod-b")).toBe("run **`npm te|st`** now")
    expect(pressing("run `npm te|st` now", "Mod-b", "Mod-b")).toBe("run `npm te|st` now")
    expect(pressing("run `npm ‹test›` now", "Mod-i")).toBe("run *‹`npm test`›* now")
    expect(pressing("run ‹it `npm› test` now", "Mod-b")).toBe("run **‹it `npm test`›** now")
    expect(pressing("run `npm te|st` now", "Mod-k")).toBe("run [`npm test`](|) now")
  })

  it("leaves a code block as it is", () => {
    expect(pressing("```\nco|de\n```", "Mod-b")).toBe("```\nco|de\n```")
    expect(pressing("```\n‹code›\n```", "Mod-b")).toBe("```\n‹code›\n```")
    expect(pressing("```\nco|de\n```", "Mod-k")).toBe("```\nco|de\n```")
    expect(pressing("‹one\n\n```\ncode\n```\n\ntwo›", "Mod-b")).toBe("‹**one**\n\n```\ncode\n```\n\n**two**›")
  })
})
