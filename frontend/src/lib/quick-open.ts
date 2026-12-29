import { hangulKeys, isHangul } from "@/lib/hangul-keys"
import type { WorkspaceEntry } from "@/types"

export interface QuickOpenItem {
  path: string
  name: string
  relative: string
}

/** Every document in the tree, folders left out, in the tree's own order. */
export function documentsIn(entries: readonly WorkspaceEntry[]): QuickOpenItem[] {
  return entries.flatMap((entry) => entry.isDir
    ? documentsIn(entry.children ?? [])
    : [{ path: entry.path, name: entry.name, relative: entry.relative }])
}

/** How many results the switcher draws. Past this a reader types more. */
export const QUICK_OPEN_LIMIT = 50

/** The documents whose path holds what was typed, best first.
 *
 *  Each word of the query is matched on its own, its characters in order, so
 *  "plan alpha" finds alpha/plan.md. A word is matched against the name before
 *  the whole relative path, so "note" puts note.md ahead of notes/plan.md. Both
 *  sides are NFC: macOS hands back file names decomposed, and a Hangul name
 *  typed into the field never matched the same name read off the disk. Hangul
 *  is matched while its last syllable is still being typed, after everything
 *  that holds that syllable as it stands. */
export function rankDocuments<Item extends Pick<QuickOpenItem, "name" | "relative">>(
  items: readonly Item[], query: string, limit = QUICK_OPEN_LIMIT,
): Item[] {
  const words = query.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return items.slice(0, limit)
  const scored: { item: Item; score: number }[] = []
  for (const item of items) {
    const name = item.name.normalize("NFC").toLowerCase()
    let relative: string | null = null
    let score: number | null = 0
    for (const [index, word] of words.entries()) {
      const typing = index === words.length - 1
      const inName = fitOf(word, name, typing)
      const found: number | null = inName === null
        ? fitOf(word, relative ??= item.relative.normalize("NFC").toLowerCase(), typing)
        : inName + 100
      if (found === null) { score = null; break }
      score += found
    }
    if (score !== null) scored.push({ item, score })
  }
  // The shorter name first, so a name that is the query comes before one that
  // goes on; then the shorter path.
  scored.sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length
    || a.item.relative.length - b.item.relative.length
    || byNumber.compare(a.item.relative, b.item.relative))
  return scored.slice(0, limit).map(({ item }) => item)
}

const byNumber = new Intl.Collator(undefined, { numeric: true })
const boundary = new Set(" \t\u00a0/\\._-")

/** The word's score in the text. The last word typed may end in a Hangul
    syllable that is not finished, so where it is not there as it stands it is
    looked for as the start of one, for less. */
function fitOf(word: string, text: string, typing: boolean): number | null {
  const asItStands = scoreOf(word, text, indexOf)
  if (asItStands !== null) return asItStands + 50
  return typing && isHangul(word[word.length - 1]) ? scoreOf(word, text, unfinishedIndexOf) : null
}

type Find = (text: string, character: string, from: number) => number

const indexOf: Find = (text, character, from) => text.indexOf(character, from)

/** Where the letters of an unfinished syllable are typed next. The syllable
    after counts as well: 횡 is on the way to 회의. */
const unfinishedIndexOf: Find = (text, character, from) => {
  const keys = hangulKeys(character)
  for (let at = from; at < text.length; at += 1) {
    if (isHangul(text[at]) && hangulKeys(text.slice(at, at + 2)).startsWith(keys)) return at
  }
  return -1
}

/** How well the word's characters, taken in order, fit the text at the best
    place for them: more for runs, for starting words, and for starting the
    text. Null when they are not all there. The first place each one fits is not
    enough: "plan" in "people-plan" would be scored on the p of people. The last
    character is found by `findLast`. */
function scoreOf(word: string, text: string, findLast: Find): number | null {
  // Every place the word so far can end, in order, and its best score there.
  let places: number[] = []
  let scores: number[] = []
  for (let typed = 0; typed < word.length; typed += 1) {
    const find = typed === word.length - 1 ? findLast : indexOf
    const nextPlaces: number[] = []
    const nextScores: number[] = []
    let passed = 0 // how many of the places lie ahead of `at`
    let before = 0 // the best score among them
    for (let at = find(text, word[typed], typed && places[0] + 1); at >= 0; at = find(text, word[typed], at + 1)) {
      while (passed < places.length && places[passed] < at) before = Math.max(before, scores[passed++])
      const run = passed && places[passed - 1] === at - 1 ? scores[passed - 1] + 3 : 0
      const start = at === 0 ? 3 : boundary.has(text[at - 1]) ? 2 : 0
      nextPlaces.push(at)
      nextScores.push(Math.max(before, run) + 1 + start)
    }
    if (!nextPlaces.length) return null
    places = nextPlaces
    scores = nextScores
  }
  return Math.max(...scores)
}
