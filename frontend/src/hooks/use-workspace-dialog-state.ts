import { useLayoutEffect, useState } from "react"

import type { WorkspaceEntry } from "@/types"

/** Dialog targets contain workspace paths and entry objects. A new activation
    invalidates them even when the selected path string stayed the same. */
export function useWorkspaceDialogState(activationEpoch: number) {
  const [createOpen, setCreateOpen] = useState(false)
  const [createFolderOpen, setCreateFolderOpen] = useState(false)
  const [renamingEntry, setRenamingEntry] = useState<WorkspaceEntry | null>(null)
  const [movingEntry, setMovingEntry] = useState<WorkspaceEntry | null>(null)
  const [iconEntry, setIconEntry] = useState<WorkspaceEntry | null>(null)

  useLayoutEffect(() => {
    setCreateOpen(false)
    setCreateFolderOpen(false)
    setRenamingEntry(null)
    setMovingEntry(null)
    setIconEntry(null)
  }, [activationEpoch])

  return {
    createOpen, setCreateOpen,
    createFolderOpen, setCreateFolderOpen,
    renamingEntry, setRenamingEntry,
    movingEntry, setMovingEntry,
    iconEntry, setIconEntry,
  }
}
