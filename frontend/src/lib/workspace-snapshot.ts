import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

export function findWorkspaceEntry(entries: WorkspaceEntry[] | undefined, path: string): WorkspaceEntry | null {
  for (const entry of entries ?? []) {
    if (entry.path === path) return entry
    const nested = findWorkspaceEntry(entry.children, path)
    if (nested) return nested
  }
  return null
}

export function workspaceEntries(snapshot: WorkspaceSnapshot) {
  return snapshot.tree ?? (snapshot as WorkspaceSnapshot & { entries?: WorkspaceEntry[] }).entries
}

export function patchWorkspaceEntryIdentity(
  snapshot: WorkspaceSnapshot, path: string, identity: string,
): WorkspaceSnapshot {
  if (!identity) return snapshot
  const patch = (entries: WorkspaceEntry[]): [WorkspaceEntry[], boolean] => {
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]
      if (entry.path === path) {
        if (entry.identity === identity) return [entries, false]
        const next = [...entries]
        // Saved here, or just read: a change marked before is not this text.
        next[index] = { ...entry, identity, outside: undefined } as WorkspaceEntry
        return [next, true]
      }
      const [children, changed] = patch(entry.children ?? [])
      if (changed) {
        const next = [...entries]
        next[index] = { ...entry, children } as WorkspaceEntry
        return [next, true]
      }
    }
    return [entries, false]
  }
  const [tree, changed] = patch(workspaceEntries(snapshot) ?? [])
  return changed ? { ...snapshot, tree } as WorkspaceSnapshot : snapshot
}

/** Which file is meant by a path, as the folder's list has it now. */
export function typedForIn(snapshot: WorkspaceSnapshot | null, path: string) {
  const listed = snapshot && findWorkspaceEntry(workspaceEntries(snapshot), path)
  return { identity: listed?.identity ?? "", workspace: snapshot?.path ?? "" }
}
