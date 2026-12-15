import { useEffect, useState } from "react"

/** How many documents are remembered as recent. */
const recentLimit = 20

/**
 * The documents shown most recently, newest first, the one in front left out:
 * what Quick Open offers before anything is typed, as Obsidian's switcher does.
 * Kept for this window's life, not written anywhere.
 */
export function useRecentDocuments(activePath: string | null): readonly string[] {
  const [shown, setShown] = useState<string[]>([])
  useEffect(() => {
    if (!activePath) return
    setShown((list) => [activePath, ...list.filter((path) => path !== activePath)].slice(0, recentLimit + 1))
  }, [activePath])
  return shown.filter((path) => path !== activePath)
}

/** The items with the recent ones first, newest first, the rest as they were. */
export function recentFirst<Item extends { path: string }>(items: readonly Item[], recent: readonly string[]): Item[] {
  const rank = new Map(recent.map((path, index) => [path, index]))
  const known = items.filter((item) => rank.has(item.path)).sort((a, b) => rank.get(a.path)! - rank.get(b.path)!)
  return [...known, ...items.filter((item) => !rank.has(item.path))]
}
