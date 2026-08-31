import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, it } from "vitest"

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")
const applier = read("./theme.ts")
const stylesheet = read("../styles/theme.css")

/**
 * The two classes the app puts on the root element are written as bare strings
 * here and matched by hand in the stylesheet. Nothing tied them, and the failure
 * is silent in the worst way: rename one on either side and the reader picks
 * Dark, or Softer, and the window does not change. No error, nothing to retry,
 * and the setting still reads as chosen because the choice was stored.
 *
 * The palette test beside this one carries a third copy of these names in the
 * selectors it models, and it would catch the stylesheet losing a class - the
 * ratios it computes would stop matching the ones the settings panel prints.
 * What it cannot see is this file drifting instead, which is the half left over.
 */
it("puts on classes the stylesheet actually defines", () => {
  const applied = [...applier.matchAll(/classList\.toggle\("([^"]+)"/g)].map((m) => m[1])

  expect(applied.length).toBeGreaterThan(0)
  for (const name of applied) {
    expect(stylesheet, `.${name} is applied but the stylesheet never mentions it`)
      .toMatch(new RegExp(`\\.${name}\\b`))
  }
})
