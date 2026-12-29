import { ChangeSet, Text } from "@codemirror/state"
import { expect, it } from "vitest"

import { lineToHold, type HeldLine } from "@/editor/held-place"

const doc = (...lines: string[]) => Text.of(lines)
const heldIn = (text: Text, ...numbers: number[]): HeldLine[] =>
  numbers.map((number, index) => ({ pos: text.line(number).from, text: text.line(number).text, offset: index * 28 }))

it("holds the first line on screen that is still as it was", () => {
  const before = doc("# Title", "being rewritten", "read here", "and here")
  const changes = ChangeSet.of({ from: 8, to: 23, insert: "written again\nin two lines" }, before.length)
  const after = changes.apply(before)

  const held = lineToHold(heldIn(before, 2, 3, 4), changes, after)

  expect(held.line).toMatchObject({ pos: after.line(4).from, offset: 28 })
})

it("finds its lines again once a file cut short is whole", () => {
  const before = doc("# Title", "one", "read this line", "last")
  const cut = ChangeSet.of({ from: 8, to: before.length }, before.length)
  const lost = lineToHold(heldIn(before, 3, 4), cut, cut.apply(before))
  expect(lost.line).toBeNull()

  const back = ChangeSet.of({ from: 8, insert: "new\none\nread this line\nlast" }, 8)
  const after = back.apply(cut.apply(before))
  expect(lineToHold(lost.lines, back, after).line).toMatchObject({ pos: after.line(4).from, offset: 0 })
})

it("does not take one of several lines alike for the one that went", () => {
  const before = doc("a", "same", "b")
  const changes = ChangeSet.of({ from: 0, to: before.length, insert: "same\nx\nsame" }, before.length)

  expect(lineToHold(heldIn(before, 2), changes, changes.apply(before)).line).toBeNull()
})
