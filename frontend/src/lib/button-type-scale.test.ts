// @vitest-environment node
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const entry = readFileSync(new URL("../index.css", import.meta.url), "utf8")

/** Measured in the running app, and in the built stylesheet: every text-size
    utility on a <button> was ignored - the settings options asked for 12px and
    drew at 16, which is what pushed those rows past the edge of the panel.
    Unlayered rules beat everything inside a layer, so a bare `button { font:
    inherit }` out here outranks `.text-xs` in `@layer utilities`. Tailwind's own
    preflight already says font: inherit for buttons, from inside a layer, where
    a utility can still win. */
describe("the entry stylesheet", () => {
  it("does not reset the font on buttons outside a layer", () => {
    const unlayered = entry.slice(entry.lastIndexOf("@import"))

    for (const rule of unlayered.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/(^|,)\s*(button|input|select|textarea)\s*(,|$)/m.test(rule[1])) continue
      expect(rule[2]).not.toMatch(/font\s*:/)
      expect(rule[2]).not.toMatch(/font-size\s*:/)
    }
  })

  // The reason the rule is there at all: the window chrome is draggable, and a
  // control inside it has to stay clickable.
  it("still keeps buttons and fields clickable in the draggable chrome", () => {
    expect(entry).toMatch(/--wails-draggable:\s*no-drag/)
  })
})
