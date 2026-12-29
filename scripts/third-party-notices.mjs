// Writes THIRD_PARTY_NOTICES.md: the licence of every package that is in the
// built app, npm and Go, read from the build itself rather than from a list
// kept by hand. With --check it writes nothing and fails when the file is out of
// date. A licence it does not know stops it, so that a new one is looked at.
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const frontend = path.join(root, "frontend")
const output = path.join(root, "THIRD_PARTY_NOTICES.md")
const go = (...args) => execFileSync("go", args, { cwd: root, encoding: "utf8", env: { ...process.env, GOOS: "darwin", CGO_ENABLED: "1" } }).trim()

/** The directory of the package a file belongs to. */
function packageOf(file) {
  let directory = path.dirname(file)
  while (directory.includes("node_modules")) {
    const manifest = path.join(directory, "package.json")
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).version) return directory
    directory = path.dirname(directory)
  }
  return null
}

/** What the frontend is built of: every module that left code in a chunk, and
    every stylesheet read, which fonts come with. */
async function npmDirectories() {
  const { build } = await import(path.join(frontend, "node_modules/vite/dist/node/index.js"))
  const files = []
  const record = {
    name: "record-what-is-bundled",
    generateBundle(_, bundle) {
      files.push(...this.getWatchFiles().filter((file) => file.endsWith(".css")))
      for (const chunk of Object.values(bundle)) {
        for (const [id, module] of Object.entries(chunk.modules ?? {})) if (module.renderedLength) files.push(id)
      }
    },
  }
  await build({ root: frontend, configFile: path.join(frontend, "vite.config.ts"), logLevel: "error", build: { write: false }, plugins: [record] })
  const inPackages = files.map((file) => file.replace(/^\0|\?.*$/g, "")).filter((file) => file.includes("node_modules"))
  return [...new Set(inPackages.map(packageOf).filter(Boolean))]
}

function licenceText(directory) {
  const names = readdirSync(directory)
  const files = names.filter((name) => /^(?:licen[sc]e|copying|notice|ofl)/i.test(name)).sort()
  if (files.length) return files.map((name) => readFileSync(path.join(directory, name), "utf8").trim()).join("\n\n")
  const readme = names.find((name) => /^readme/i.test(name))
  return /(?:^|\n)#+\s*licen[sc]e\s*\n([\s\S]*)/i.exec(readme ? readFileSync(path.join(directory, readme), "utf8") : "")?.[1].trim() ?? ""
}

const kinds = [
  ["OFL-1.1", /SIL OPEN FONT LICENSE/i],
  ["Apache-2.0", /Apache License\s+Version 2\.0/],
  ["MIT", /Permission is hereby granted, free of charge/],
  ["ISC", /Permission to use, copy, modify, and(?:\/or)? distribute this software/],
  ["BSD", /Redistribution and use in source and binary forms/],
]

function entry(name, version, directory) {
  const text = licenceText(directory).replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "")
  const kind = kinds.find(([, words]) => words.test(text))?.[0]
  if (!kind) throw new Error(`${name} ${version}: no licence this script knows, in ${directory}`)
  return { name: version ? `${name} ${version}` : name, kind, text }
}

const npm = (await npmDirectories()).map((directory) => {
  const { name, version } = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"))
  return entry(name, version, directory)
})
// The tags wails build compiles with, which decide what is linked.
const modules = go("list", "-tags", "desktop,production", "-deps", "-f", "{{with .Module}}{{if not .Main}}{{.Path}}\t{{.Version}}\t{{.Dir}}{{end}}{{end}}", ".")
const linked = [...new Set(modules.split("\n").filter(Boolean))].map((line) => entry(...line.split("\t")))
// Go's own licence is the one its modules carry, word for word; not every
// installation of Go keeps it in the same place.
linked.push(entry("The Go standard library and runtime", "", go("list", "-m", "-f", "{{.Dir}}", "golang.org/x/sys")))

/** Packages under the same words are listed once, above them. */
function section(title, entries) {
  const byText = new Map()
  for (const { name, kind, text } of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    byText.set(text, { kind, names: [...(byText.get(text)?.names ?? []), name] })
  }
  const parts = [...byText].map(([text, { kind, names }]) => `### ${names.join(", ")}\n\n${kind}\n\n~~~~text\n${text}\n~~~~`)
  return `## ${title}\n\n${parts.join("\n\n")}`
}

const written = `# Third-Party Notices

MDWN is built of the packages below, each under its own licence. Written by
\`make notices\` from what is in the built app; not edited by hand.

${section("Interface and fonts", npm)}

${section("Native app", linked)}
`

if (!process.argv.includes("--check")) {
  writeFileSync(output, written)
  console.log(`${npm.length} npm packages, ${linked.length} Go modules`)
} else if (!existsSync(output) || readFileSync(output, "utf8") !== written) {
  console.error("THIRD_PARTY_NOTICES.md is out of date. Run make notices.")
  process.exit(1)
}
