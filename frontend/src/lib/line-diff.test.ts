import { describe, expect, it } from "vitest"

import { diffLines } from "@/lib/line-diff"

const lines = (text: string) => text.split("\n")
const diff = (a: string, b: string) => diffLines(lines(a), lines(b)).map((hunk) => [hunk.fromA, hunk.toA, hunk.fromB, hunk.toB])

/** What a diff is for: the parts it leaves out are the same on both sides, so
    putting each hunk's new lines in place of its old ones gives the new text. */
function patched(a: string[], b: string[]) {
  const out: string[] = []
  let at = 0
  for (const hunk of diffLines(a, b)) {
    out.push(...a.slice(at, hunk.fromA), ...b.slice(hunk.fromB, hunk.toB))
    at = hunk.toA
  }
  return [...out, ...a.slice(at)]
}

describe("diffLines", () => {
  it("finds nothing in two equal texts", () => expect(diff("a\nb", "a\nb")).toEqual([]))
  it("finds a line added", () => expect(diff("a\nc", "a\nb\nc")).toEqual([[1, 1, 1, 2]]))
  it("finds a line removed", () => expect(diff("a\nb\nc", "a\nc")).toEqual([[1, 2, 1, 1]]))
  it("finds a line changed", () => expect(diff("a\nb\nc", "a\nB\nc")).toEqual([[1, 2, 1, 2]]))

  it("keeps changes apart where lines between them are the same", () => {
    expect(diff("a\nb\nc\nd\ne", "A\nb\nc\nd\nE")).toEqual([[0, 1, 0, 1], [4, 5, 4, 5]])
  })

  /** Lines that repeat - blank ones above all - are no help in telling where a
      paragraph went in. */
  it("finds a paragraph put among others apart by blank lines", () => {
    expect(diff("one\n\ntwo\n\nthree", "one\n\nnew\n\ntwo\n\nthree")).toEqual([[2, 2, 2, 4]])
  })

  it("puts the new text together again, whatever changed", () => {
    let seed = 7
    const random = (below: number) => (seed = seed * 16807 % 2147483647) % below
    for (let round = 0; round < 300; round += 1) {
      const a = Array.from({ length: random(40) }, () => `line ${random(12)}`)
      const b = a.flatMap((line) => random(5) === 0 ? [] : random(5) === 0 ? [line, `line ${random(12)}`] : [line])
      expect(patched(a, b)).toEqual(b)
    }
  })

  it("takes little time over a large document changed all through", () => {
    const a = Array.from({ length: 20_000 }, (_, index) => index % 2 ? "" : `Paragraph ${index} of the document.`)
    const b = a.map((line, index) => index % 14 === 0 ? `${line} Changed.` : line)
    const started = performance.now()
    expect(diffLines(a, b)).toHaveLength(Math.ceil(20_000 / 14))
    expect(performance.now() - started).toBeLessThan(500)
  })
})
