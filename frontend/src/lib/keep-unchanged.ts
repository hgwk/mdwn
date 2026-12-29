import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

/**
 * A listing just read, made of the objects already held wherever they say the
 * same: the rows are drawn again only for an entry that is a new object, and a
 * folder of five thousand documents was redrawn whole when one was added.
 *
 * The one held is returned itself when nothing changed.
 */
export function keepUnchanged(held: WorkspaceSnapshot, next: WorkspaceSnapshot): WorkspaceSnapshot {
  const tree = keepEntries(held.tree, next.tree)
  return tree === held.tree && sameBut("tree", held, next) ? held : { ...next, tree } as WorkspaceSnapshot
}

function keepEntries(held: WorkspaceEntry[], next: WorkspaceEntry[]): WorkspaceEntry[] {
  const byPath = new Map(held.map((entry) => [entry.path, entry]))
  const kept = next.map((entry) => {
    const before = byPath.get(entry.path)
    if (!before) return entry
    const children = before.children && entry.children ? keepEntries(before.children, entry.children) : entry.children
    if (children === before.children && sameBut("children", before, entry)) return before
    return children === entry.children ? entry : { ...entry, children } as WorkspaceEntry
  })
  return kept.length === held.length && kept.every((entry, index) => entry === held[index]) ? held : kept
}

/** Every field but one, by whatever names they have: one added to the listing
    later must not be a change this overlooks. */
function sameBut(left: string, before: object, after: object) {
  const old = before as Record<string, unknown>
  const now = after as Record<string, unknown>
  return Object.keys({ ...old, ...now }).every((key) => key === left || old[key] === now[key])
}
