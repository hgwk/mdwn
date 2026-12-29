import { diffLines, type LineHunk } from "@/lib/line-diff"

export const linesIn = (text: string) => text.split(/\r\n|\r|\n/)

/**
 * Whether a change from outside reaches what the reader wrote: the lines in
 * which `now` differs from `without`, the same text without the reader's doing.
 * It does when it changes one of those places, puts back what the reader took
 * out, or leaves a line of theirs out - as a program does that writes back the
 * whole of a file it read before the reader's last words.
 */
export function reachesReaderLines(now: string[], without: string[], next: string[]): boolean {
  const readers = diffLines(now, without)
  if (!readers.length) return false
  const outside = diffLines(now, next)
  if (readers.some((place) => outside.some((change) => meet(place, change)))) return true
  const times = (lines: string[]) => lines.reduce((found, line) => found.set(line, (found.get(line) ?? 0) + 1), new Map<string, number>())
  const [here, there] = [times(now), times(next)]
  return readers.some(({ fromA, toA }) => now.slice(fromA, toA)
    .some((line) => line.trim() && (there.get(line) ?? 0) < here.get(line)!))
}

/** The text without the reader's doing, once a change from outside is in it.
    Where the change reached the reader's lines, what it says is all there is. */
export function withoutReaderLines(now: string[], without: string[], next: string[]): string[] {
  const outside = diffLines(now, next)
  const result: string[] = []
  let at = 0
  for (const place of diffLines(now, without)) {
    if (outside.some((change) => meet(place, change))) continue
    const moved = outside.reduce((by, { fromA, toA, fromB, toB }) => toA <= place.fromA ? by + toB - fromB - (toA - fromA) : by, 0)
    result.push(...next.slice(at, place.fromA + moved), ...without.slice(place.fromB, place.toB))
    at = place.toA + moved
  }
  return [...result, ...next.slice(at)]
}

/** Only beside a place is not in it, unless there is nothing left of the place. */
function meet(place: LineHunk, change: LineHunk): boolean {
  if (place.fromA === place.toA) return change.fromA <= place.fromA && place.fromA <= change.toA
  return change.fromA < place.toA && place.fromA < change.toA
}
