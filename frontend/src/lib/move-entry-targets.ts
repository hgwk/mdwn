import { isSameOrDescendant, relativePathSegments } from "@/lib/remap-path"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"
import { t } from "@/lib/i18n"

export interface MoveEntryTarget {
  path: string
  identity: string
  label: string
}

function parentPath(entries: WorkspaceEntry[], sourcePath: string, parent: string): string | null {
  for (const entry of entries) {
    if (entry.path === sourcePath) return parent
    if (entry.children) {
      const found = parentPath(entry.children, sourcePath, entry.path)
      if (found) return found
    }
  }
  return null
}

function isInsideSource(targetPath: string, source: WorkspaceEntry): boolean {
  return source.isDir && isSameOrDescendant(targetPath, source.path)
}

export function moveEntryTargets(
  snapshot: WorkspaceSnapshot,
  source: WorkspaceEntry,
): MoveEntryTarget[] {
  const currentParent = parentPath(snapshot.tree, source.path, snapshot.path)
  const targets: MoveEntryTarget[] = []
  if (snapshot.path !== currentParent) {
    targets.push({
      path: snapshot.path,
      identity: snapshot.identity ?? "",
      label: t("{name} — workspace root", { name: snapshot.name }),
    })
  }
  const visit = (entries: WorkspaceEntry[]) => {
    for (const entry of entries) {
      if (!entry.isDir) continue
      if (entry.path !== currentParent && !isInsideSource(entry.path, source)) {
        const relative = relativePathSegments(snapshot.path, entry.path)
        targets.push({
          path: entry.path,
          identity: entry.identity ?? "",
          label: relative?.join("/") || entry.name,
        })
      }
      if (entry.children) visit(entry.children)
    }
  }
  visit(snapshot.tree)
  return targets
}
