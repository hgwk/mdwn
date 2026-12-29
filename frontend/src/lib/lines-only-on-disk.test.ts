import { expect, it } from "vitest"

import { linesOnlyOnDisk } from "@/lib/lines-only-on-disk"

it("counts what the disk has and neither the reader's text nor the one it began from", () => {
  expect(linesOnlyOnDisk("a\n\nb\n", "A\n\nb\n", "a\n\nb\n\nc\n\nd\n")).toBe(2)
  // The rest of a file read halfway, with the line it stopped in.
  expect(linesOnlyOnDisk("a\nb", "a\nb mine", "a\nb and more\nc\nd\n")).toBe(3)
})

it("does not count what the reader changed or took out", () => {
  expect(linesOnlyOnDisk("a\nb\nc\n", "A\nc\n", "a\nb\nc\nd\n")).toBe(1)
  expect(linesOnlyOnDisk("a\nb\n", "a\n", "b\n")).toBe(0)
})

it("does not count lines in another place, empty lines or line endings", () => {
  expect(linesOnlyOnDisk("a\nb\nc\n", "a\nb\nC\n", "b\na\nc\n")).toBe(0)
  expect(linesOnlyOnDisk("a\nb\n", "a\nB\n", "a\n\n\n  \nb\n")).toBe(0)
  expect(linesOnlyOnDisk("a\nb\n", "a\nB\n", "a\r\nb\r\n")).toBe(0)
})

it("counts another copy of a line that is already there", () => {
  expect(linesOnlyOnDisk("- x\n", "- x\nmine\n", "- x\n- x\n- x\n")).toBe(2)
})

it("counts against the reader's text alone when nothing says what that began from", () => {
  expect(linesOnlyOnDisk(undefined, "a\nmine\n", "a\nb\n")).toBe(1)
})
