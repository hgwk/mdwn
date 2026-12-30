import { createElement, Fragment, type ReactNode } from "react"

/**
 * The words of the interface in the reader's language.
 *
 * The English is written where it is used and is the key to the others, in
 * src/locales. One with no translation is shown in English. The language is
 * known before the app is loaded (main.tsx) and stays until it is opened again,
 * as the native menus do, so a table made as a module loads may call t().
 */
export type Language = "en" | "ko" | "ja"

interface Catalog {
  interface: Record<string, string>
  /** What the Go side says, with {names} where its own words are not. */
  backend: Record<string, string>
}

const catalogs: Record<Exclude<Language, "en">, () => Promise<{ default: Catalog }>> = {
  ko: () => import("@/locales/ko.json"),
  ja: () => import("@/locales/ja.json"),
}

type Values = Record<string, string | number>

let words: Record<string, string> = {}
let sayings: { pattern: RegExp; names: string[]; said: string }[] = []

export async function speak(language: string) {
  const load = language === "ko" || language === "ja" ? catalogs[language] : null
  const catalog = load && (await load()).default
  words = catalog?.interface ?? {}
  sayings = Object.entries(catalog?.backend ?? {}).map(([message, said]) => sayingOf(message, said))
    // The one that leaves the least open is the one that was meant.
    .sort((a, b) => a.names.length - b.names.length || b.pattern.source.length - a.pattern.source.length)
  document.documentElement.lang = load ? language : "en"
}

const placeholder = /\{(\w+)\}/g
const fill = (text: string, values: Values) =>
  text.replace(placeholder, (whole, name: string) => name in values ? String(values[name]) : whole)

export function t(text: string, values?: Values): string {
  const said = Object.hasOwn(words, text) ? words[text] : text
  return values ? fill(said, values) : said
}

/** The same with elements in the places the text names. */
export function tn(text: string, nodes: Record<string, ReactNode>): ReactNode[] {
  return t(text).split(placeholder).map((part, index) => createElement(Fragment, { key: index }, index % 2 ? nodes[part] : part))
}

function sayingOf(message: string, said: string) {
  const names: string[] = []
  const source = message.split(placeholder).map((part, index) => {
    if (index % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    names.push(part)
    return "([^]+)"
  }).join("")
  return { pattern: new RegExp(`^${source}$`), names, said }
}

/** A message of the Go side's, which is always English, or as it was when it is
    none that is known. A cause inside one is said in the language as well. */
export function backendMessage(message: string): string {
  for (const { pattern, names, said } of sayings) {
    const found = pattern.exec(message)
    if (!found) continue
    return fill(said, Object.fromEntries(names.map((name, index) =>
      [name, name === "cause" ? backendMessage(found[index + 1]) : found[index + 1]])))
  }
  return message
}
