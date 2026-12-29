import { describe, expect, it } from "vitest"

import { headingLineFor, headingsIn } from "@/lib/headings"

describe("the headings of a document", () => {
  it("finds each level with its line, in order", () => {
    expect(headingsIn("# One\n\ntext\n\n## Two\n###### Six ##\n")).toEqual([
      { line: 1, level: 1, text: "One" },
      { line: 5, level: 2, text: "Two" },
      { line: 6, level: 6, text: "Six" },
    ])
  })

  it("passes over a # inside a fenced block", () => {
    expect(headingsIn("```sh\n# a comment\n```\n# Real\n").map((h) => h.text)).toEqual(["Real"])
    expect(headingsIn("~~~\n# no\n```\n# still code\n~~~\n# yes\n").map((h) => h.text)).toEqual(["yes"])
  })

  it("does not take a hash without a space, or a tag, for a heading", () => {
    expect(headingsIn("#tag\n#!shebang\n")).toEqual([])
  })

  it("numbers lines the same whatever the line endings", () => {
    expect(headingsIn("intro\r\n# CRLF\r\n").map((h) => h.line)).toEqual([2])
  })

  /** CodeMirror splits on the one separator the file mostly uses; a stray LF in
      a CRLF file stays inside its line there, so it must here too. */
  it("numbers lines the way the editor does in a file of mixed endings", () => {
    expect(headingsIn("a\r\nb\nc\r\n# H\r\n").map((h) => h.line)).toEqual([3])
  })
})

it("finds a Korean heading by its link however either is composed", () => {
  const [whole, apart] = ["다음-할-일".normalize("NFC"), "다음-할-일".normalize("NFD")]
  for (const heading of ["다음 할 일".normalize("NFC"), "다음 할 일".normalize("NFD")]) {
    expect(headingLineFor(`x\n\n## ${heading}\n`, whole)).toBe(3)
    expect(headingLineFor(`x\n\n## ${heading}\n`, apart)).toBe(3)
  }
})
