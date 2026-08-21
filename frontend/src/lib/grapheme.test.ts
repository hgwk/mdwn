import { describe, expect, it } from "vitest"

import { lastGrapheme } from "@/lib/grapheme"

describe("lastGrapheme", () => {
  it.each([
    ["a📓", "📓"],
    ["x🇰🇷", "🇰🇷"],
    ["x👍🏽", "👍🏽"],
    ["x👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦"],
  ])("keeps the last complete character in %s", (value, expected) => {
    expect(lastGrapheme(value)).toBe(expected)
  })
})
