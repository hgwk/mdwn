import { diffLines } from "@/lib/line-diff"

const lines = (text: string) => text.trimEnd().split(/\r\n|\r|\n/)
const endsItsLine = (text: string) => /[\r\n]$/.test(text)

/**
 * Whether something is gone from the end of a text: how a file looks while a
 * program that emptied it is still writing it again, and also how it looks when
 * its last lines were changed. "within a line" is a file that stops where no
 * text is likely to end, or holds nothing.
 */
export function endGone(before: string, now: string): "within a line" | "after a line" | null {
  const [old, next] = [lines(before), lines(now)]
  const last = diffLines(old, next).at(-1)
  const missing = before.trim() && last?.toA === old.length ? last.toA - last.fromA : 0
  if (!endsItsLine(now)) {
    const written = next.at(-1)!
    if (before.trim() && !now.trim()) return "within a line"
    if (endsItsLine(before) || (last && missing > last.toB - last.fromB)) return "within a line"
    if (missing && old.at(-1) !== written && old[last!.fromA + last!.toB - last!.fromB - 1]?.startsWith(written)) return "within a line"
  }
  // One that goes on from where the text stopped, to the end of a line, is the
  // rest of a file that was read halfway: nothing is gone.
  return missing && !(endsItsLine(now) && now.startsWith(before)) ? "after a line" : null
}

/** Whether a file reads as the text it was with some places changed, and not as
    a file put in its place that shares little with it. */
export function carriesOn(before: string, now: string): boolean {
  if (endGone(before, now)) return false
  const old = lines(before)
  const written = (some: string[]) => some.filter((line) => line.trim()).length
  const changed = diffLines(old, lines(now)).reduce((sum, { fromA, toA }) => sum + written(old.slice(fromA, toA)), 0)
  return changed * 2 <= written(old)
}
