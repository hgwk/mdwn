import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import ts from "typescript"
import { describe, expect, it } from "vitest"

import { formattingCommands, formattingShortcuts } from "@/editor/formatting"
import { tableCommands } from "@/editor/table-edit"
import { finderLabels } from "@/lib/finder-label"
import { formatShortcuts, shortcuts } from "@/lib/shortcuts"
import ja from "@/locales/ja.json"
import ko from "@/locales/ko.json"

const root = fileURLToPath(new URL("..", import.meta.url))
const sources = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name) && !/test|\.d\.ts$/.test(name))
  .map((name) => ts.createSourceFile(name, readFileSync(join(root, name), "utf8"), ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS))

/** Everything in the first argument of a t() or tn(), either side of a choice,
    and every other text there is. */
const asked = new Set<string>()
const written = new Set<string>()
const untold: string[] = []
/** Names, which are the same in every language. */
const names = new Set(["MDWN", "mdwn", "mdwn skill setup", "notes.md"])
const needsWords = (text: string) => /[A-Za-z]{2}/.test(text) && !names.has(text.trim())
const isText = (node: ts.Node): node is ts.StringLiteralLike => ts.isStringLiteralLike(node)
for (const source of sources) {
  const visit = (node: ts.Node, inside: boolean) => {
    if (isText(node)) (inside ? asked : written).add(node.text)
    if (ts.isJsxText(node) && needsWords(node.text)) untold.push(`${source.fileName}: ${node.text.trim()}`)
    if (ts.isJsxAttribute(node) && /^(aria-label|title|placeholder|label|hint|description|\w+(Label|Text))$/.test(node.name.getText(source))
      && node.initializer && isText(node.initializer) && needsWords(node.initializer.text)) untold.push(`${source.fileName}: ${node.initializer.text}`)
    if (ts.isCallExpression(node) && /^tn?$/.test(node.expression.getText(source))) {
      node.arguments.forEach((argument, index) => visit(argument, index === 0))
    } else if (inside && ts.isConditionalExpression(node)) {
      visit(node.condition, false)
      visit(node.whenTrue, true)
      visit(node.whenFalse, true)
    } else ts.forEachChild(node, (child) => visit(child, inside))
  }
  visit(source, false)
}
/** Kept in English in a table, and told in the language where it is drawn. */
const named = [
  ...[...shortcuts, ...formatShortcuts, ...formattingCommands, ...formattingShortcuts, ...tableCommands].map(({ label }) => label),
  ...finderLabels.map(({ name }) => name), "Saved", "Edited", "Saving…", "Save failed", "Not on disk",
]
/** Said by the Go side, and told as the interface's own. */
const fromGo = ["Open Markdown Folder", "Trash"]

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

describe.each([["Korean", ko], ["Japanese", ja]])("the words in %s", (_language, catalog) => {
  it("are there for everything the interface says", () => {
    const missing = [...asked, ...named].filter((text) => /[A-Za-z]{2}/.test(text) && !Object.hasOwn(catalog.interface, text))
    expect(missing).toEqual([])
  })

  it("keep every place a name or a number goes in", () => {
    for (const part of [catalog.interface, catalog.menu, catalog.backend]) {
      for (const [text, said] of Object.entries(part)) expect(placeholders(said), text).toEqual(placeholders(text))
    }
  })
})

it("holds the same texts in each language, and none the app no longer says", () => {
  expect(Object.keys(ja.interface)).toEqual(Object.keys(ko.interface))
  expect(Object.keys(ja.menu)).toEqual(Object.keys(ko.menu))
  expect(Object.keys(ja.backend)).toEqual(Object.keys(ko.backend))
  const said = new Set([...asked, ...written, ...named, ...fromGo])
  expect(Object.keys(ko.interface).filter((text) => !said.has(text))).toEqual([])
})

it("leaves no text in a component that would stay in English", () => {
  expect(untold).toEqual([])
})
