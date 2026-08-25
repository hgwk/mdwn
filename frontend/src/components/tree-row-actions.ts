import type { WorkspaceEntry } from "@/types"

/** What a row can do, shared by the row and by its menu. Kept apart from the tree
    so the menu can live in its own file without importing the tree back. */
export interface RowActions {
  onOpen: (path: string) => Promise<void>
  onToggleFavorite: (path: string) => void
  onRename: (entry: WorkspaceEntry) => void
  /** Renaming in place, from the row itself. Rejects on refusal, which the row
      needs so the field can stay open with what was typed still in it. */
  onRenameTo: (entry: WorkspaceEntry, name: string) => Promise<void>
  onTrash: (entry: WorkspaceEntry) => void
  onMoveRequest: (entry: WorkspaceEntry) => void
  onMove: (path: string, targetFolder: string, sourceIdentity: string, targetIdentity: string) => Promise<void>
  onSetLabel: (path: string, label: number, expectedIdentity: string) => void
  onSetIcon: (path: string, icon: string, expectedIdentity: string) => Promise<void>
  onResetIcon: (path: string, expectedIdentity: string) => void
  trashSupported: boolean
  trashDisplayName: string
}
