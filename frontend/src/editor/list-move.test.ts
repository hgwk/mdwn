// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { pressing } from "@/editor/key-press.test-support"

const up = "Alt-ArrowUp"
const down = "Alt-ArrowDown"
const copyUp = "Shift-Alt-ArrowUp"
const copyDown = "Shift-Alt-ArrowDown"

describe("moving a list item", () => {
  it("leaves the numbers in order", () => {
    expect(pressing("1. a\n2. b|\n3. c", up)).toBe("1. b|\n2. a\n3. c")
    expect(pressing("1. a\n2. b|\n3. c", down)).toBe("1. a\n2. c\n3. b|")
    expect(pressing("5) a|\n6) b", down)).toBe("5) b\n6) a|")
    expect(pressing("1. a\n1. b|", up)).toBe("1. b|\n1. a")
  })

  it("takes the items under it along, past the whole of the next item", () => {
    expect(pressing("- a|\n  - x\n- b\n  - y", down)).toBe("- b\n  - y\n- a|\n  - x")
    expect(pressing("- a\n  - x\n- b|", up)).toBe("- b|\n- a\n  - x")
    expect(pressing("- a\n\n  more\n- b|", up)).toBe("- b|\n- a\n\n  more")
  })

  it("moves the selected items together", () => {
    expect(pressing("1. a\n2. ‹b\n3. c›\n4. d", up)).toBe("1. ‹b\n2. c›\n3. a\n4. d")
    expect(pressing("1. ‹a\n2. b›\n3. c", down)).toBe("1. c\n2. ‹a\n3. b›")
  })

  it("keeps the blank line between the items of a spaced list", () => {
    expect(pressing("1. a\n\n2. b|", up)).toBe("1. b|\n\n2. a")
  })

  it("keeps items nested when their parent's number gets wider or narrower", () => {
    expect(pressing("9. a|\n   - x\n10. b\n    - y", down)).toBe("9. b\n   - y\n10. a|\n    - x")
  })

  it("stays inside a quote", () => {
    expect(pressing("> 1. a\n> 2. b|\n>    - x", up)).toBe("> 1. b|\n>    - x\n> 2. a")
  })

  it("comes back exactly with the opposite key", () => {
    expect(pressing("1. a\n   - x\n2. b|\n   - y\n3. c", up, down)).toBe("1. a\n   - x\n2. b|\n   - y\n3. c")
  })
})

/** Obsidian 1.15.1 kept an item inside its list and was asked to undo it. */
describe("moving an item past the end of its list", () => {
  it("goes on a line at a time, with the items under it", () => {
    expect(pressing("# H\n- a|\n  - x\n- b", up)).toBe("- a|\n  - x\n# H\n- b")
    expect(pressing("- a\n- b|\n  - x\n\npara", down)).toBe("- a\n\n- b|\n  - x\npara")
  })

  it("enters the next item from the one above it", () => {
    expect(pressing("- a\n  - x|\n- b\n  - y", down)).toBe("- a\n- b\n  - x|\n  - y")
  })

  it("numbers the list it leaves and the one it joins", () => {
    expect(pressing("1. a\n   1. x\n   2. y|\n2. b\n   1. z", down)).toBe("1. a\n   1. x\n2. b\n   1. y|\n   2. z")
    expect(pressing("- a\n  1. x|\n  2. y", up)).toBe("  1. x|\n- a\n  1. y")
  })

  it("stops at the ends of the document", () => {
    expect(pressing("1. a|\n2. b", up)).toBe("1. a|\n2. b")
    expect(pressing("1. a\n2. b|", down)).toBe("1. a\n2. b|")
  })
})

describe("copying a list item", () => {
  it("copies what is under it and numbers the rest again", () => {
    expect(pressing("1. a|\n   - x\n2. b", copyDown)).toBe("1. a\n   - x\n2. a|\n   - x\n3. b")
    expect(pressing("1. a|\n   - x\n2. b", copyUp)).toBe("1. a|\n   - x\n2. a\n   - x\n3. b")
    expect(pressing("- a|\n  - x", copyDown)).toBe("- a\n  - x\n- a|\n  - x")
  })

  it("keeps a list that writes every number the same, and a spaced one spaced", () => {
    expect(pressing("1. a|\n1. b", copyDown)).toBe("1. a\n1. a|\n1. b")
    expect(pressing("- a|\n\n- b", copyDown)).toBe("- a\n\n- a|\n\n- b")
  })
})

it("moves and copies any other line as before", () => {
  expect(pressing("a\nb|", up)).toBe("b|\na")
  expect(pressing("a|\nb", copyDown)).toBe("a\na|\nb")
  expect(pressing("- a\n  more|\n- b", up)).toBe("  more|\n- a\n- b")
})
