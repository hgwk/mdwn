import type { WorkspaceEntry } from "@/types"

export type TreeOrder = "name" | "modified"

/** What each folder came out as, for as long as the listing keeps the folder:
    a row is drawn again for an entry that is a new object. */
const newestFirst = new WeakMap<WorkspaceEntry, WorkspaceEntry>()

/** The listing comes by name, folders first. By date, folders keep that and the
    documents in each are newest first, as in Obsidian. */
export function inOrder(entries: WorkspaceEntry[], order: TreeOrder): WorkspaceEntry[] {
  if (order === "name") return entries
  return entries.map(folderInOrder)
    .sort((left, right) => left.isDir || right.isDir ? 0 : (right.modified ?? 0) - (left.modified ?? 0))
}

function folderInOrder(entry: WorkspaceEntry): WorkspaceEntry {
  if (!entry.children) return entry
  const known = newestFirst.get(entry)
  if (known) return known
  const ordered = { ...entry, children: inOrder(entry.children, "modified") } as WorkspaceEntry
  newestFirst.set(entry, ordered)
  return ordered
}
