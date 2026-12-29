import { expect, it } from "vitest"

import { reachesReaderLines, withoutReaderLines } from "@/lib/reader-lines"

const read = ["a", "", "b", "", "c", "", "d"]
const now = ["a", "", "b", "mine", "", "c, mine", "", "d"]

it("knows an outside change that leaves the reader's lines alone", () => {
  expect(reachesReaderLines(now, read, ["A", ...now.slice(1)])).toBe(false)
  expect(reachesReaderLines(now, read, [...now, "", "e"])).toBe(false)
  expect(reachesReaderLines(now, read, [...now.slice(0, 3), "theirs", ...now.slice(3)])).toBe(false)
  expect(reachesReaderLines(now, now, read)).toBe(false)
})

it("knows one that takes them out, changes them, or puts back what they took out", () => {
  expect(reachesReaderLines(now, read, ["A", ...read.slice(1)])).toBe(true)
  expect(reachesReaderLines(now, read, now.map((line) => line === "c, mine" ? "c, theirs" : line))).toBe(true)
  expect(reachesReaderLines(now, read, now.filter((line) => line !== "mine"))).toBe(true)
  expect(reachesReaderLines(["a", "d"], ["a", "b", "d"], ["a", "b", "d", "e"])).toBe(true)
})

it("keeps telling the reader's lines from what came since", () => {
  const next = ["new", "", ...now, "e"]
  expect(withoutReaderLines(now, read, next)).toEqual(["new", "", ...read, "e"])
  expect(reachesReaderLines(next, withoutReaderLines(now, read, next), ["new", "", ...read, "e"])).toBe(true)
})
