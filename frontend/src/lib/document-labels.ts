import { pathSegments } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"

function documentStem(name: string) {
  return name.replace(/\.(md|markdown)$/i, "")
}

function ancestorPrefix(ancestors: string[], depth: number) {
  return depth ? ancestors.slice(-depth).join("/") : ""
}

/** Add the shortest set of ancestors that makes duplicate document names
    unique. Both slash styles are accepted because sessions can be opened from
    a Windows workspace while the UI itself uses one portable separator. */
export function tabLabels(documents: Pick<DocumentSession, "path" | "name">[]) {
  const entries = documents.map((document) => {
    const parts = pathSegments(document.path)
    return {
      stem: documentStem(document.name),
      name: document.name,
      ancestors: parts.slice(0, -1),
    }
  })
  const counts = new Map<string, number>()
  for (const entry of entries) counts.set(entry.stem, (counts.get(entry.stem) ?? 0) + 1)
  const depths = entries.map((entry) => (counts.get(entry.stem) ?? 0) > 1 ? 1 : 0)

  let changed = true
  while (changed) {
    const labels = entries.map((entry, index) => {
      const depth = depths[index]
      const prefix = ancestorPrefix(entry.ancestors, depth)
      return prefix ? `${prefix}/${entry.stem}` : entry.stem
    })
    const collisions = new Map<string, number[]>()
    labels.forEach((label, index) => collisions.set(label, [...(collisions.get(label) ?? []), index]))
    changed = false
    for (const indexes of collisions.values()) {
      if (indexes.length < 2) continue
      // Only when the next folder along actually differs between them. Two
      // documents in one folder whose names differ by nothing but the extension
      // - report.md and report.markdown, both of which MDWN opens - can never be
      // separated by more folder path, and deepening them anyway walked all the
      // way to the top of the filesystem: measured, a tab labelled
      // "private/tmp/scratch/ws/january/report.md", truncated from the end in a
      // control capped at max-w-52, so the reader saw the part that names
      // nothing. The extension fallback below is what answers for them.
      const nextPrefixes = new Set(
        indexes.map((index) => ancestorPrefix(entries[index].ancestors, depths[index] + 1)),
      )
      if (nextPrefixes.size < 2) continue
      for (const index of indexes) {
        if (depths[index] < entries[index].ancestors.length) {
          depths[index] += 1
          changed = true
        }
      }
    }
  }

  const labels = entries.map((entry, index) => {
    const prefix = ancestorPrefix(entry.ancestors, depths[index])
    return prefix ? `${prefix}/${entry.stem}` : entry.stem
  })
  const finalCounts = new Map<string, number>()
  for (const label of labels) finalCounts.set(label, (finalCounts.get(label) ?? 0) + 1)
  const nameCounts = new Map<string, number>()
  for (const entry of entries) nameCounts.set(entry.name, (nameCounts.get(entry.name) ?? 0) + 1)
  // Still colliding means no amount of folder path separates them, so the
  // extension goes back on - it is the only thing left that differs. The folder
  // stays on only where the name alone would still collide with another
  // document's: two files in one folder need nothing more than their extensions.
  return labels.map((label, index) => {
    if ((finalCounts.get(label) ?? 0) < 2) return label
    if ((nameCounts.get(entries[index].name) ?? 0) < 2) return entries[index].name
    const prefix = ancestorPrefix(entries[index].ancestors, depths[index])
    return prefix ? `${prefix}/${entries[index].name}` : entries[index].name
  })
}
