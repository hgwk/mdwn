import { diff } from "@codemirror/merge"

export interface MergedChanges {
  text: string
  /** What the disk's side does to the reader's text, in that text's offsets. */
  changes: { from: number, to: number, insert: string }[]
}
/** The first line of the reader's text where both sides changed the same place. */
export interface OverlappingChanges { overlapLine: number }

/** A line with its own ending, so no byte of either side is written anew. */
const linesOf = (text: string) => text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []

/** Character codes a line can be given: all but the halves of surrogate pairs,
    which the comparison will not cut between. */
const surrogates = 0xd800, afterSurrogates = 0xe000, codes = 0x10000 - (afterSurrogates - surrogates)

/**
 * A document changed in two places since `base`, with both changes in it - or
 * where they meet, when they do. Whole lines are compared, and changes with no
 * unchanged line between them are taken to meet, as git takes them: which of
 * the two should come first is not something to guess.
 *
 * Null when there is nothing to put together: one side changed nothing, or both
 * say the same.
 *
 * Loaded when a conflict is on screen; see use-keep-both.
 */
export function mergeChanges(base: string, mine: string, disk: string): MergedChanges | OverlappingChanges | null {
  if (mine === base || disk === base || mine === disk) return null
  const lines = { base: linesOf(base), mine: linesOf(mine), disk: linesOf(disk) }
  // A character for each different line, which makes comparing lines the
  // comparison of text the editor already carries.
  const known = new Map<string, number>()
  const coded = (side: string[]) => {
    const parts: string[] = []
    for (const line of side) {
      let code = known.get(line)
      if (code === undefined) known.set(line, code = known.size)
      parts.push(String.fromCharCode(code < surrogates ? code : code + afterSurrogates - surrogates))
    }
    return parts.join("")
  }
  const from = coded(lines.base), toMine = coded(lines.mine), toDisk = coded(lines.disk)
  if (known.size > codes) return null
  // Past this many differences it settles for a rougher answer, never a wrong one.
  const effort = { scanLimit: 1000 }
  const ours = diff(from, toMine, effort), theirs = diff(from, toDisk, effort)

  const offsets = [0]
  for (const line of lines.mine) offsets.push(offsets[offsets.length - 1] + line.length)
  const changes: MergedChanges["changes"] = []
  let next = 0
  // How far the reader's lines have moved from the base's.
  let moved = 0
  for (const their of theirs) {
    while (next < ours.length && ours[next].toA < their.fromA) {
      moved = ours[next].toB - ours[next].toA
      next += 1
    }
    const insert = lines.disk.slice(their.fromB, their.toB).join("")
    const our = ours[next]
    if (our && our.fromA <= their.toA) {
      const same = our.fromA === their.fromA && our.toA === their.toA
        && lines.mine.slice(our.fromB, our.toB).join("") === insert
      if (!same) return { overlapLine: our.fromB + 1 }
      continue
    }
    changes.push({ from: offsets[their.fromA + moved], to: offsets[their.toA + moved], insert })
  }
  let text = "", at = 0
  for (const change of changes) {
    text += mine.slice(at, change.from) + change.insert
    at = change.to
  }
  return { text: text + mine.slice(at), changes }
}
