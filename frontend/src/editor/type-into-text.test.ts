import { describe, expect, it } from "vitest"

import { typeIntoText } from "@/editor/type-into-text"

const atTheTop = () => ({ anchor: 0, head: 0 })

describe("text typed into a document no editor shows", () => {
  it("goes after the byte order mark the file begins with", () => {
    const typed = typeIntoText("\ufeff# a\r\nb\r\n", "X\nY", atTheTop)
    expect(typed.content).toBe("\ufeffX\r\nY# a\r\nb\r\n")
    expect(typed.caret).toBe(4)
  })

  it("brings no mark into a file without one", () => {
    expect(typeIntoText("# a\n", "X", atTheTop).content).toBe("X# a\n")
  })
})
