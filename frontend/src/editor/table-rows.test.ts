// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { pressing } from "@/editor/key-press.test-support"

const head = "| a | b |\n| --- | --- |\n"

describe("Enter in a table", () => {
  it("goes to the cell below instead of cutting the row in two", () => {
    expect(pressing("| a | b¦ |\n| --- | --- |\n| 1 | 2 |\n", "Enter")).toBe(`${head}| 1 | ¦2 |\n`)
    expect(pressing(`${head}| 1¦ | 2 |\n| 3 | 4 |\n`, "Enter")).toBe(`${head}| 1 | 2 |\n| ¦3 | 4 |\n`)
  })

  it("adds a row under the last one, in the same column", () => {
    expect(pressing(`${head}| 1 | 2¦ |\n\nafter`, "Enter")).toBe(`${head}| 1 | 2 |\n|  | ¦ |\n\nafter`)
  })

  it("leaves the table from an empty last row, with the blank line that ends it", () => {
    expect(pressing(`${head}| 1 | 2¦ |`, "Enter", "Enter")).toBe(`${head}| 1 | 2 |\n\n¦`)
    expect(pressing(`${head}| 1 | 2 |\n|  | ¦ |\n\nafter`, "Enter")).toBe(`${head}| 1 | 2 |\n\n¦\n\nafter`)
  })

  it("keeps a quoted table's new row in the quote", () => {
    expect(pressing("> | a | b |\n> | --- | --- |\n> | 1¦ | 2 |", "Enter")).toBe("> | a | b |\n> | --- | --- |\n> | 1 | 2 |\n> | ¦ |  |")
  })

  it("reaches the last cell of a row that has fewer", () => {
    expect(pressing(`${head}| 1 | 2¦ |\n| 3 |\n`, "Enter")).toBe(`${head}| 1 | 2 |\n| ¦3 |\n`)
  })

  it("is an ordinary line break outside the cells, where a table is written by hand", () => {
    expect(pressing(`${head}| 1 | 2 |¦`, "Enter")).toBe(`${head}| 1 | 2 |\n¦`)
    expect(pressing(`¦${head}`, "Enter")).toBe(`\n¦${head}`)
    expect(pressing("a¦ | b", "Enter")).toBe("a\n¦| b")
  })
})

describe("a table that begins on a list item's own line", () => {
  const inItem = (last: string) => `- | a | b |\n  | --- | --- |\n${last}`

  it("counts its columns from the table and not from the list's dash", () => {
    expect(pressing(inItem("  | 1¦ | 2 |"), "Enter")).toBe(inItem("  | 1 | 2 |\n  | ¦ |  |"))
    expect(pressing("- | a¦ | b |\n  | --- | --- |\n  | 1 | 2 |", "Enter")).toBe(inItem("  | ¦1 | 2 |"))
    expect(pressing("1. | a | b¦ |\n   | --- | --- |\n   | 1 | 2 |", "Enter")).toBe("1. | a | b |\n   | --- | --- |\n   | 1 | ¦2 |")
  })

  it("goes through the same cells with Tab", () => {
    expect(pressing("- | a¦ | b |\n  | --- | --- |\n  | 1 | 2 |", "Tab")).toBe("- | a | ¦b |\n  | --- | --- |\n  | 1 | 2 |")
    expect(pressing(inItem("  | 1 | 2¦ |"), "Tab")).toBe(inItem("  | 1 | 2 |\n  | ¦ |  |"))
    expect(pressing("- | a | b¦ |\n  | --- | --- |\n  | 1 | 2 |", "Shift-Tab")).toBe("- | ¦a | b |\n  | --- | --- |\n  | 1 | 2 |")
  })
})

it("takes a row of dashes for the row it is, under the delimiter row", () => {
  expect(pressing(`${head}| -¦ | - |\n| 3 | 4 |`, "Tab")).toBe(`${head}| - | ¦- |\n| 3 | 4 |`)
  expect(pressing(`${head}| 1¦ | 2 |\n| - | - |`, "Enter")).toBe(`${head}| 1 | 2 |\n| ¦- | - |`)
})
