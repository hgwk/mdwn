import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "vitest"

const srcRoot = fileURLToPath(new URL("..", import.meta.url))
const palette = readFileSync(join(srcRoot, "styles/theme.css"), "utf8")

function shippedSources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return shippedSources(path)
    if (!/\.tsx?$/.test(name) || name.includes(".test.")) return []
    return [path]
  })
}

/**
 * Colours and fonts reach the editor's own theme, and a few components, as
 * var(--token) written in TypeScript against tokens declared in the stylesheet.
 * Nothing tied the two. A token renamed in the palette leaves the var() with
 * nothing to resolve to, and CSS drops the whole declaration - so the source
 * editor's headings, links and comments lose their colour, and the app carries on
 * with no error and nothing to retry.
 *
 * A token set on the element that uses it does not need the palette. Those are
 * recognised by the file declaring it as an inline style, which is how the toggle
 * group passes its own spacing through - and is why comparing against the
 * stylesheet alone reported it as missing when it is not.
 */
const declared = new Set([...palette.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]))
const references = shippedSources(srcRoot).flatMap((path) => {
  const source = readFileSync(path, "utf8")
  const own = new Set([...source.matchAll(/"(--[a-z0-9-]+)"\s*:/g)].map((match) => match[1]))
  return [...source.matchAll(/var\((--[a-z0-9-]+)\)/g)]
    .map((match) => match[1])
    .filter((token) => !own.has(token))
    .map((token) => ({ token, path: path.slice(srcRoot.length) }))
})

it("finds tokens to check, so this is not vacuous", () => {
  expect(references.length).toBeGreaterThan(10)
  expect(declared.size).toBeGreaterThan(10)
})

it("declares every palette token the TypeScript asks for", () => {
  const missing = references.filter(({ token }) => !declared.has(token))
  expect(missing.map(({ token, path }) => `${token} in ${path}`)).toEqual([])
})
