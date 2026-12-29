import { expect, it } from "vitest"

import { replacingText } from "@/lib/replacing-text"

const applied = (mine: string, text: string) => {
  const { changes: [{ from, to, insert }] } = replacingText(mine, text)
  return mine.slice(0, from) + insert + mine.slice(to)
}

it("changes only the lines that differ", () => {
  expect(replacingText("a\r\nb\r\nc\r\n", "a\r\nB\r\nc\r\n").changes).toEqual([{ from: 3, to: 6, insert: "B\r\n" }])
})

it("arrives at the other text, whatever the two are", () => {
  const texts = ["", "a", "a\n", "a\na\n", "a\na", "\n", "\r\n", "\r\n\r\n", "b\r\na\r\n", "a\r\n", "\ufeffa\n", "aa\na\n", "가\n나\n"]
  for (const mine of texts) for (const text of texts) expect(applied(mine, text)).toBe(text)
})
