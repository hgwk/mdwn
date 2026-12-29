import { describe, expect, it } from "vitest"

import { mergeChanges } from "@/lib/merge-changes"

const textOf = (base: string, mine: string, disk: string) => {
  const merged = mergeChanges(base, mine, disk)
  return merged && "text" in merged ? merged.text : merged
}
/** The disk's changes alone, put into the reader's text. */
const applied = (mine: string, changes: { from: number, to: number, insert: string }[]) =>
  [...changes].reverse().reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), mine)

describe("changes made to one document in two places", () => {
  it("keeps both when they are apart", () => {
    expect(textOf("one\n\ntwo\n\nthree\n", "ONE\n\ntwo\n\nthree\n", "one\n\ntwo\n\nTHREE\nfour\n"))
      .toBe("ONE\n\ntwo\n\nTHREE\nfour\n")
  })

  it("names the reader's line where both changed the same one", () => {
    expect(mergeChanges("one\n\ntwo\n", "new\n\none\n\nmine\n", "one\n\ntheirs\n")).toEqual({ overlapLine: 5 })
  })

  it("takes neighbouring lines as one place, as git does", () => {
    expect(mergeChanges("one\ntwo\n", "ONE\ntwo\n", "one\nTWO\n")).toEqual({ overlapLine: 1 })
    expect(mergeChanges("one\n", "one\nmine\n", "one\ntheirs\n")).toEqual({ overlapLine: 2 })
  })

  it("takes a change both made once", () => {
    expect(textOf("a\n\nb\n\nc\n", "a\n\nB\n\nc\nmine\n", "disk\na\n\nB\n\nc\n")).toBe("disk\na\n\nB\n\nc\nmine\n")
  })

  it("has nothing to offer when only one side changed, or both say the same", () => {
    expect(mergeChanges("a\n", "b\n", "a\n")).toBeNull()
    expect(mergeChanges("a\n", "a\n", "b\n")).toBeNull()
    expect(mergeChanges("a\n", "b\n", "b\n")).toBeNull()
  })

  it("keeps every line ending and the end of the file as they were", () => {
    expect(textOf("a\r\n\r\nb\r\n\r\nc", "A\r\n\r\nb\r\n\r\nc", "a\r\n\r\nb\r\n\r\nc\r\n")).toBe("A\r\n\r\nb\r\n\r\nc\r\n")
    expect(textOf("a\n\nb\r\n\nc\n", "A\n\nb\r\n\nc\n", "a\n\nb\r\n\nc")).toBe("A\n\nb\r\n\nc")
  })

  it("loses nothing of either side, whatever the two did", () => {
    let seed = 7
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    let kept = 0, refused = 0
    for (let round = 0; round < 3000; round += 1) {
      const ending = ["\n", "\r\n", "\r"][random(3)]
      // Few different lines, so the comparison has repeats to be misled by.
      const base = Array.from({ length: 4 + random(24) }, () => ["", "a", "b", `l${random(9)}`][random(4)])
      let mark = 0
      const edited = (side: string) => {
        const lines = [...base], added: string[] = []
        for (let edit = 1 + random(3); edit > 0; edit -= 1) {
          const line = `${side}${round}.${mark += 1}`
          const remove = random(3) === 0 ? 0 : 1
          const insert = random(4) === 0 ? [] : [line]
          added.push(...insert)
          lines.splice(random(lines.length + 1), remove, ...insert)
        }
        return { text: lines.join(ending) + (random(3) ? ending : ""), added: added.filter((line) => lines.includes(line)) }
      }
      const original = base.join(ending) + (random(3) ? ending : "")
      const mine = edited("mine"), disk = edited("disk")
      const merged = mergeChanges(original, mine.text, disk.text)
      if (!merged) continue
      if (!("text" in merged)) { refused += 1; continue }
      kept += 1
      const lines = merged.text.split(ending)
      for (const line of [...mine.added, ...disk.added]) expect(lines.filter((item) => item === line)).toHaveLength(1)
      expect(applied(mine.text, merged.changes)).toBe(merged.text)
      // The other way round is the same document.
      expect(textOf(original, disk.text, mine.text)).toBe(merged.text)
      // Lines neither side has were not made up, and what either deleted is counted out.
      const count = (text: string, line: string) => text.split(ending).filter((item) => item === line).length
      for (const line of new Set(base)) {
        if (line === "") continue
        const least = count(mine.text, line) + count(disk.text, line) - count(original, line)
        expect(count(merged.text, line)).toBeGreaterThanOrEqual(Math.max(0, least))
        expect(count(merged.text, line)).toBeLessThanOrEqual(Math.max(count(mine.text, line), count(disk.text, line)))
      }
    }
    expect(kept).toBeGreaterThan(300)
    expect(refused).toBeGreaterThan(300)
  })
})
