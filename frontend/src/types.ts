import type { workspace } from "../wailsjs/go/models"

export type WorkspaceEntry = workspace.Entry
export type WorkspaceSnapshot = workspace.Snapshot
export type RenameResult = workspace.RenameResult
export type TrashResult = workspace.TrashResult

export interface TrashTarget {
  entry: WorkspaceEntry
  identity: string
}

export interface DocumentSession extends workspace.Document {
  dirty: boolean
}
