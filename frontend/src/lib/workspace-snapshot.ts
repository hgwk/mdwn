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
