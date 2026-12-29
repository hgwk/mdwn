// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { pressing } from "@/editor/key-press.test-support"

describe("Enter in a list", () => {
  it("leaves the list from an empty item, the second as well as any later one", () => {
    expect(pressing("- one|", "Enter", "Enter")).toBe("- one\n|")
    expect(pressing("- one\n- two|", "Enter", "Enter")).toBe("- one\n- two\n|")
    expect(pressing("1. one|", "Enter", "Enter")).toBe("1. one\n|")
    expect(pressing("- [ ] one|", "Enter", "Enter")).toBe("- [ ] one\n|")
  })

  it("steps out one level from an empty nested item", () => {
    expect(pressing("- a\n  - b|", "Enter", "Enter")).toBe("- a\n  - b\n- |")
    expect(pressing("- a\n  - b|", "Enter", "Enter", "Enter")).toBe("- a\n  - b\n|")
  })

  it("goes on with an item that has text, numbering the ones after it", () => {
    expect(pressing("1. one|\n2. two", "Enter")).toBe("1. one\n2. |\n3. two")
    expect(pressing("- [x] one|", "Enter")).toBe("- [x] one\n- [ ] |")
    expect(pressing("- one\n\n- two|", "Enter")).toBe("- one\n\n- two\n\n- |")
  })

  it("still takes the mark away with Backspace", () => {
    expect(pressing("- |", "Backspace")).toBe("|")
  })
})
