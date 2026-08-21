import type { Dispatch, SetStateAction } from "react"

import { CreateDocumentDialog } from "@/components/create-document-dialog"
import { CreateFolderDialog } from "@/components/create-folder-dialog"
import { MoveEntryDialog } from "@/components/move-entry-dialog"
import { RenameEntryDialog } from "@/components/rename-entry-dialog"
import { SetIconDialog } from "@/components/set-icon-dialog"
import { TrashEntryDialog } from "@/components/trash-entry-dialog"
import type { TrashTarget, WorkspaceEntry, WorkspaceSnapshot } from "@/types"

interface WorkspaceDialogsProps {
  snapshot: WorkspaceSnapshot
  createOpen: boolean
  setCreateOpen: Dispatch<SetStateAction<boolean>>
  createFolderOpen: boolean
  setCreateFolderOpen: Dispatch<SetStateAction<boolean>>
  renamingEntry: WorkspaceEntry | null
  setRenamingEntry: Dispatch<SetStateAction<WorkspaceEntry | null>>
  movingEntry: WorkspaceEntry | null
  setMovingEntry: Dispatch<SetStateAction<WorkspaceEntry | null>>
  iconEntry: WorkspaceEntry | null
  setIconEntry: Dispatch<SetStateAction<WorkspaceEntry | null>>
  onSetIcon: (path: string, icon: string, expectedIdentity: string) => Promise<void>
  trashTarget: TrashTarget | null
  onTrashOpenChange: (open: boolean) => void
  trashDisplayName: string
  trashRecoverable: boolean
  onCreateDocument: (parent: string, name: string) => Promise<void>
  onCreateFolder: (parent: string, name: string) => Promise<void>
  onRename: (path: string, name: string, identity: string) => Promise<void>
  onMove: (path: string, target: string, sourceIdentity: string, targetIdentity: string) => Promise<void>
  onTrash: (path: string, identity: string) => Promise<void>
}

export function WorkspaceDialogs(props: WorkspaceDialogsProps) {
  return (
    <>
      <CreateDocumentDialog open={props.createOpen} workspacePath={props.snapshot.path} onOpenChange={props.setCreateOpen} onCreate={props.onCreateDocument} />
      <CreateFolderDialog open={props.createFolderOpen} parent={props.snapshot.path} onOpenChange={props.setCreateFolderOpen} onCreate={props.onCreateFolder} />
      <RenameEntryDialog entry={props.renamingEntry} onOpenChange={(open) => { if (!open) props.setRenamingEntry(null) }} onRename={props.onRename} />
      <SetIconDialog entry={props.iconEntry} onOpenChange={(open) => { if (!open) props.setIconEntry(null) }} onSet={props.onSetIcon} />
      <MoveEntryDialog entry={props.movingEntry} snapshot={props.snapshot} onOpenChange={(open) => { if (!open) props.setMovingEntry(null) }} onMove={props.onMove} />
      <TrashEntryDialog
        target={props.trashTarget}
        onOpenChange={props.onTrashOpenChange}
        onTrash={props.onTrash}
        displayName={props.trashDisplayName}
        recoverable={props.trashRecoverable}
      />
    </>
  )
}
