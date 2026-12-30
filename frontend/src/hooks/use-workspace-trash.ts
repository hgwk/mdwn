import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import { InspectEntry, TrashEntry } from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import type { useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { requireApplied } from "@/lib/applied-outcome"
import { shortenName } from "@/lib/display-name"
import { requireEntryIdentity } from "@/lib/entry-identity"
import { displayErrorMessage } from "@/lib/go-error-message"
import { GuardedSaveFailure } from "@/hooks/use-unsaved-guard"
import { guardedSaveFailureMessage } from "@/lib/guarded-save-message"
import type { ReportOperationFailure } from "@/lib/operation-failure"
import { isSameOrDescendant } from "@/lib/remap-path"
import { findWorkspaceEntry, workspaceEntries } from "@/lib/workspace-snapshot"
import type { TrashTarget, WorkspaceEntry, WorkspaceSnapshot } from "@/types"
import { t } from "@/lib/i18n"

interface WorkspaceTrashOptions {
  sessions: Pick<ReturnType<typeof useDocumentSessions>, "documentsRef" | "removeDocuments">
  workspaceGeneration: MutableRefObject<number>
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot | null) => void
  setActivePath: Dispatch<SetStateAction<string | null>>
  setOperationError: ReportOperationFailure
  reportGuardFailure: (cause: unknown) => void
  runWorkspaceOperation: <T>(operation: () => Promise<T>) => Promise<T>
  runGuarded: ReturnType<typeof useUnsavedGuard>["runGuarded"]
}

/** Moving an entry to the Trash: checking first that the row still names the
    same thing on disk, then asking about unsaved text inside it. */
export function useWorkspaceTrash({
  sessions, workspaceGeneration, snapshotRef, setSnapshot, setActivePath,
  setOperationError, reportGuardFailure, runWorkspaceOperation, runGuarded,
}: WorkspaceTrashOptions) {
  const trashInspection = useRef(0)
  const inspectTrashTarget = useCallback(async (entry: WorkspaceEntry): Promise<TrashTarget | null> => {
    const request = ++trashInspection.current
    const workspaceAtStart = workspaceGeneration.current
    const originalSnapshot = snapshotRef.current
    const originalEntry = originalSnapshot ? findWorkspaceEntry(workspaceEntries(originalSnapshot), entry.path) : null
    if (!originalSnapshot || originalEntry !== entry) return null
    try {
      // Bounded, like every other name that reaches the strip. A name runs to the
      // 255 bytes the filesystem allows, and an entry can genuinely arrive without
      // an identity: a folder that is readable but not searchable lists its
      // documents while their identities cannot be inspected. Measured in the
      // running app, a 243 character name there put 291 characters in the strip.
      const subject = `\u201C${shortenName(entry.name)}\u201D`
      const capturedIdentity = requireEntryIdentity(entry.identity, subject)
      const currentIdentity = await runWorkspaceOperation(
        () => InspectEntry(entry.path, capturedIdentity),
      )
      const stale = request !== trashInspection.current
        || workspaceGeneration.current !== workspaceAtStart
        || snapshotRef.current?.path !== originalSnapshot.path
      if (stale) return null
      const verifiedIdentity = requireEntryIdentity(currentIdentity, subject)
      setOperationError(null)
      return { entry, identity: verifiedIdentity }
    } catch (cause) {
      const current = request === trashInspection.current
        && workspaceGeneration.current === workspaceAtStart
        && snapshotRef.current?.path === originalSnapshot.path
      if (current) {
        setOperationError(displayErrorMessage(cause))
      }
      return null
    }
  }, [runWorkspaceOperation, setOperationError])
  const trashEntry = useCallback(async (path: string, expectedIdentity: string) => {
    const workspaceAtStart = workspaceGeneration.current
    const originalSnapshot = snapshotRef.current
    const originalEntry = originalSnapshot && originalSnapshot.path !== path
      ? findWorkspaceEntry(workspaceEntries(originalSnapshot), path)
      : null
    if (originalSnapshot && originalSnapshot.path !== path && !originalEntry) {
      const cause = new Error(t("The item is no longer in this workspace."))
      setOperationError(cause.message)
      throw cause
    }
    const assertCurrentWorkspace = () => {
      const current = snapshotRef.current
      const unchanged = workspaceGeneration.current === workspaceAtStart
        && current?.path === originalSnapshot?.path
      if (!unchanged) throw new Error(t("The workspace changed before the item could be moved to Trash."))
    }
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
    try { assertCurrentWorkspace() } catch (cause) { reportGuardFailure(cause); throw cause }
    return runGuarded(
    { title: t("Save changes before moving to Trash?"), description: t("Open documents inside this item have unsaved changes.") },
    (document) => isSameOrDescendant(document.path, path),
    async (begin) => {
      // An edit still here is one the reader has just chosen to let go.
      const letGo = sessions.documentsRef.current
      const result = await runWorkspaceOperation(async () => {
        assertCurrentWorkspace()
        // What was ahead of this in the queue may have put an edit back here,
        // which nobody has been asked about.
        const edited = sessions.documentsRef.current.filter((document) =>
          document.dirty && isSameOrDescendant(document.path, path) && !letGo.includes(document))
        if (edited.length) {
          throw new GuardedSaveFailure(guardedSaveFailureMessage(edited.map(({ name }) => name)), edited.map((document) => document.path))
        }
        begin()
        const moved = requireApplied(await TrashEntry(path, expectedIdentity), t("Move to Trash"))
        assertCurrentWorkspace()
        return moved
      })
      setSnapshot(result.workspace)
      sessions.removeDocuments((document) => isSameOrDescendant(document.path, result.path))
      setActivePath((current) => current && isSameOrDescendant(current, result.path) ? null : current)
      setOperationError(result.warning || null, [result.path], {
        retryWorkspace: Boolean(result.warning),
      })
      return result
    },
    ).catch((cause) => {
      reportGuardFailure(cause)
      throw cause
    })
  }, [reportGuardFailure, runGuarded, runWorkspaceOperation, sessions.documentsRef, sessions.removeDocuments, setOperationError, setSnapshot])
  return { inspectTrashTarget, trashEntry }
}
