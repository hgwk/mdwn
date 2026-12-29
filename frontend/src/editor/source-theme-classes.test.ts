import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, it } from "vitest"

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")
// The checkbox a task is drawn as is a widget of its own, beside the decorations.
const decorations = read("./live-preview.ts") + read("./task-checkbox.ts") + read("./live-preview-blocks.ts") + read("./live-preview-tables.ts") + read("./heading-fold.ts") + read("./footnotes.ts") + read("./inline-html.ts") + read("./html-comments.ts") + read("./tags.ts") + read("./math.ts") + read("./mermaid-blocks.ts") + read("./front-matter.ts") + read("./html-blocks.ts") + read("./list-indentation.ts") + read("./korean-lines.ts") + read("./code-lines.ts")
const theme = read("./source-theme.ts")

/**
 * The source editor's own markup classes are written twice: live-preview.ts puts
 * them on a decoration, source-theme.ts gives them a weight or a size. Nothing
 * tied the two, and the failure says nothing - rename one and bold text in the
 * source view quietly stops being bold, with no error and nothing to retry.
 *
 * Both directions, because a style with no decoration left is the same mistake
 * seen from the other end: someone removed the decoration and left the rule
 * behind, and the next reader has no way to tell it is dead.
 */
const emitted = new Set(
  [...decorations.matchAll(/class(?:Name)?\s*[:=]\s*"([^"]+)"/g)]
    .flatMap((match) => match[1].split(/\s+/))
    .filter((name) => name.startsWith("cm-md-")),
)
// Every class a theme key names, compound selectors included: a callout is
// styled as ".cm-md-quote.cm-md-callout" so it outranks the plain quote.
const styled = new Set(
  [...theme.matchAll(/^\s*"([^"]*)":/gm)]
    .flatMap((key) => [...key[1].matchAll(/\.(cm-md-[a-zA-Z0-9-]+)/g)].map((match) => match[1])),
)

it("has classes to compare, so this is not vacuous", () => {
  expect(emitted.size).toBeGreaterThan(4)
  expect(styled.size).toBeGreaterThan(4)
})

it("styles every class the decorations put on", () => {
  expect([...emitted].filter((name) => !styled.has(name))).toEqual([])
})

it("leaves no rule behind for a decoration that has gone", () => {
  expect([...styled].filter((name) => !emitted.has(name))).toEqual([])
})
