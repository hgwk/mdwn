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

/** The documents whose path holds the query's characters in order, best first.
 *
 *  Matched against the name before the whole relative path, so "note" puts
 *  note.md ahead of notes/plan.md. Both sides are NFC: macOS hands back file
 *  names decomposed, and a Hangul name typed into the field never matched the
 *  same name read off the disk. */
export function rankDocuments<Item extends Pick<QuickOpenItem, "name" | "relative">>(
  items: readonly Item[], query: string, limit = QUICK_OPEN_LIMIT,
): Item[] {
  const wanted = query.normalize("NFC").toLowerCase().replace(/\s+/g, "")
  if (!wanted) return items.slice(0, limit)
  const scored: { item: Item; score: number }[] = []
  for (const item of items) {
    const name = scoreOf(wanted, item.name.normalize("NFC").toLowerCase())
    const score = name === null ? scoreOf(wanted, item.relative.normalize("NFC").toLowerCase()) : name + 100
    if (score !== null) scored.push({ item, score })
  }
  scored.sort((a, b) => b.score - a.score || a.item.relative.length - b.item.relative.length
    || a.item.relative.localeCompare(b.item.relative))
  return scored.slice(0, limit).map(({ item }) => item)
}

const boundary = /[\s/\\._-]/

/** A subsequence match, scored for runs and for starting words; null when a
    character of the query is not there at all. */
function scoreOf(query: string, text: string): number | null {
  let score = 0
  let from = 0
  let previous = -2
  for (const character of query) {
    const at = text.indexOf(character, from)
    if (at < 0) return null
    score += 1
    if (at === previous + 1) score += 3
    if (at === 0 || boundary.test(text[at - 1])) score += 2
    previous = at
    from = at + character.length
  }
  return score
}
