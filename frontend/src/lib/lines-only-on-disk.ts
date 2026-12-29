/** Each line that says something, and how often it is there. */
function counted(text: string) {
  const lines = new Map<string, number>()
  for (const line of text.split(/\r\n|\r|\n/)) if (line.trim()) lines.set(line, (lines.get(line) ?? 0) + 1)
  return lines
}

/**
 * How many lines of a file go when the reader's text is written over it: those
 * in neither that text nor the one it began from, which the reader has not seen.
 * What they changed or took out themselves is no news to them.
 *
 * Counted and not compared in order, so that a line that only moved is not
 * said to go.
 */
export function linesOnlyOnDisk(base: string | undefined, mine: string, disk: string): number {
  const [began, kept] = [counted(base ?? ""), counted(mine)]
  let only = 0
  for (const [line, times] of counted(disk)) only += Math.max(0, times - Math.max(began.get(line) ?? 0, kept.get(line) ?? 0))
  return only
}
