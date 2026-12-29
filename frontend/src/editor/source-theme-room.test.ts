import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, it } from "vitest"

const theme = readFileSync(fileURLToPath(new URL("./source-theme.ts", import.meta.url)), "utf8")

/**
 * CodeMirror measures the box of a block it draws, which a margin is outside
 * of. Each diagram and each formula with one put every line below it further
 * from where CodeMirror held it to be - 16px and 32px in the running app - and
 * with them the marks beside the text and where a press or a scroll lands.
 */
it.each(["cm-md-diagram", "cm-md-math-display", "cm-md-table-block", "cm-md-html"])("gives the block .%s its room with padding", (name) => {
  const rule = new RegExp(`"\\.${name}": \\{([^}]*)\\}`).exec(theme)?.[1]

  expect(rule).toBeDefined()
  expect(rule).not.toMatch(/margin/)
})

it("keeps the margins KaTeX brings inside the formula's own box", () => {
  expect(theme).toMatch(/"\.cm-md-math-display": \{[^}]*display: "flow-root"/)
})
