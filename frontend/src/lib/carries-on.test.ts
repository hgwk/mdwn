import { expect, it } from "vitest"

import { carriesOn, endGone } from "@/lib/carries-on"

const text = Array.from({ length: 40 }, (_, index) => `Paragraph ${index}.`).join("\n\n") + "\n"

it("knows a text with places changed, added, moved and taken out", () => {
  expect(carriesOn(text, text.replace("Paragraph 3.", "Three."))).toBe(true)
  expect(carriesOn(text, `${text}\nOne more.\n`)).toBe(true)
  expect(carriesOn(text, text.replace("Paragraph 5.\n\n", ""))).toBe(true)
  expect(carriesOn(text, text.replace("Paragraph 5.\n\n", "") + "\nParagraph 5.\n")).toBe(true)
  expect(carriesOn("a\r\nb\r\nc\r\n", "a\r\nB\r\nc\r\n")).toBe(true)
})

it("knows a text still being written, wherever it stops", () => {
  const whole = text.replace("Paragraph 3.", "Three.").replace("Paragraph 20.", "Twenty.\n\nAnd more.")
  for (let end = 0; end < whole.length - 1; end += 1) expect(carriesOn(text, whole.slice(0, end)), String(end)).toBe(false)
})

it("does not take a file put in its place for the same one", () => {
  expect(carriesOn(text, "# Another\n\nParagraph 1.\n\nNothing like it.\n\nParagraph 39.\n")).toBe(false)
})

it("is not sure of a text whose last lines are not what they were", () => {
  // It may be one that stops at the end of a line, with the rest to come.
  expect(carriesOn(text, text.replace("Paragraph 39.", "The end, said another way."))).toBe(false)
  expect(carriesOn(text, text.replace("Paragraph 39.\n", "New.\n\nMore.\n\nAnd more.\n"))).toBe(false)
})

it("tells a text that stops within a line from one that ends", () => {
  expect(endGone("a\nbcd\n", "a\nbc")).toBe("within a line")
  expect(endGone("a\nbcd", "a\nbc")).toBe("within a line")
  expect(endGone("a\nb\n", "")).toBe("within a line")
  expect(endGone("a\nb\nc", "a")).toBe("within a line")
  expect(endGone("a\nb\n", "a\n")).toBe("after a line")
  expect(endGone("a\nb\n", "a\nc\n")).toBe("after a line")
  expect(endGone("one", "two")).toBe("after a line")
  expect(endGone("a\nb", "a\nb and more")).toBe("after a line")
  // The rest of a text read while it was written: nothing of it is gone.
  expect(endGone("a\nb", "a\nb and more\nc\n")).toBe(null)
  expect(endGone("a\nb\n", "x\nb\nc\n")).toBe(null)
  expect(endGone("", "a")).toBe(null)
})
