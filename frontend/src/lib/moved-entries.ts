import type { WorkspaceEntry } from "@/types"

function index(entries: readonly WorkspaceEntry[] | undefined) {
  const byPath = new Map<string, WorkspaceEntry>()
  const byIdentity = new Map<string, WorkspaceEntry[]>()
  const visit = (each: readonly WorkspaceEntry[] | undefined) => {
    for (const entry of each ?? []) {
      byPath.set(entry.path, entry)
      if (entry.identity) byIdentity.set(entry.identity, [...byIdentity.get(entry.identity) ?? [], entry])
      visit(entry.children)
    }
  }
  visit(entries)
  return { byPath, byIdentity }
}

/**
 * Where the entries at `paths` went between two listings of one folder.
 *
 * Only what is certain: nothing is left at the old path, and one entry has the
 * same identity and was made at the same moment. An identity alone may have
 * been handed on from a deleted file to a new one, and two names of one file
 * leave no telling which is meant. Anything less is left out.
 */
export function movedEntries(
  before: readonly WorkspaceEntry[] | undefined, after: readonly WorkspaceEntry[] | undefined, paths: readonly string[],
): Map<string, string> {
  const moved = new Map<string, string>()
  if (!paths.length) return moved
  const now = index(after)
  const missing = paths.filter((path) => !now.byPath.has(path))
  if (!missing.length) return moved
  const then = index(before)
  for (const path of missing) {
    const was = then.byPath.get(path)
    if (!was?.identity || !was.created || then.byIdentity.get(was.identity)?.length !== 1) continue
    const found = now.byIdentity.get(was.identity) ?? []
    if (found.length === 1 && found[0].created === was.created && found[0].isDir === was.isDir) {
      moved.set(path, found[0].path)
    }
  }
  return moved
}
