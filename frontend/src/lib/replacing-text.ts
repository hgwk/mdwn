import type { MergedChanges } from "@/lib/merge-changes"

/** One text put in another's place as a single edit, from the first line that
    differs to the last, so the caret and the folds outside it stay. */
export function replacingText(mine: string, text: string): MergedChanges {
  const shorter = Math.min(mine.length, text.length)
  let start = 0
  while (start < shorter && mine[start] === text[start]) start += 1
  start = mine.slice(0, start).lastIndexOf("\n") + 1
  let same = 0
  while (same < shorter - start && mine[mine.length - 1 - same] === text[text.length - 1 - same]) same += 1
  // From the end of a line, and never between the two halves of its ending.
  const lineEnd = mine.indexOf("\n", mine.length - same)
  same = lineEnd < 0 ? 0 : mine.length - lineEnd - 1
  return { text, changes: [{ from: start, to: mine.length - same, insert: text.slice(start, text.length - same) }] }
}
