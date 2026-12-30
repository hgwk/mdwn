import { useCallback, useRef, useState } from "react"
import { ActivateOpenedWorkspace, OpenWorkspace, QuitApplication, QuitCancelled } from "../../wailsjs/go/main/App"
import { useDiskChanges } from "@/hooks/use-disk-changes"
import { useDocumentAutosave } from "@/hooks/use-document-autosave"
import { useDocumentSessions } from "@/hooks/use-document-sessions"
import { useHeldTyping } from "@/hooks/use-held-typing"
import { useOpeningDocument } from "@/hooks/use-opening-document"
import { useOperationFailure } from "@/hooks/use-operation-failure"
import { useRecentWorkspace, useRememberedWorkspace } from "@/hooks/use-recent-workspace"
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { useWorkspaceDocuments } from "@/hooks/use-workspace-documents"
import { useWorkspaceEntryActions } from "@/hooks/use-workspace-entry-actions"
import { useWorkspaceOperationQueue } from "@/hooks/use-workspace-operation-queue"
import { useWorkspaceTrash } from "@/hooks/use-workspace-trash"
import { forgetHistories } from "@/lib/editor-history"
import { isPickerSelectionCancelled } from "@/lib/native-error-contract"
import { actionErrorForSaveIssue } from "@/lib/operation-failure"
import { pathName, relativePathSegments } from "@/lib/remap-path"
import { patchWorkspaceEntryIdentity, typedForIn } from "@/lib/workspace-snapshot"
import type { WorkspaceSnapshot } from "@/types"
import { t } from "@/lib/i18n"
export type { Conflict } from "@/hooks/use-document-sessions"
export type { UnsavedAction } from "@/hooks/use-unsaved-guard"
export function useWorkspace(onDocumentMoved?: (from: string, to: string) => void) {
  const [snapshot, setSnapshotState] = useState<WorkspaceSnapshot | null>(null)
  const [busyCount, setBusyCount] = useState(0)
  const [activationEpoch, setActivationEpoch] = useState(0)
  const snapshotRef = useRef<WorkspaceSnapshot | null>(null)
  const typedFor = useCallback((path: string) => typedForIn(snapshotRef.current, path), [])
  const { activePath, setActivePath, openingPath, typingWaits, typingGoesTo, beginOpening } = useOpeningDocument(typedFor)
  const workspaceGeneration = useRef(0)
  const runWorkspaceOperation = useWorkspaceOperationQueue()
  const setSnapshot = useCallback((next: WorkspaceSnapshot | null) => {
    if (snapshotRef.current?.path !== next?.path) workspaceGeneration.current += 1
    snapshotRef.current = next
    setSnapshotState(next)
  }, [])
  const recordDocumentIdentity = useCallback((path: string, identity?: string) => {
    const current = snapshotRef.current
    if (!current || !identity) return
    const next = patchWorkspaceEntryIdentity(current, path, identity)
    if (next !== current) setSnapshot(next)
  }, [setSnapshot])
  const sessions = useDocumentSessions(recordDocumentIdentity)
  const { unsavedAction, resolvingUnsaved, runGuarded, resolveUnsavedAction } = useUnsavedGuard(sessions)
  useDocumentAutosave(sessions)
  useDiskChanges(sessions, { snapshotRef, setSnapshot, runWorkspaceOperation, onIdentityChange: recordDocumentIdentity,
    onDocumentMoved: (from, to) => { setActivePath((current) => current === from ? to : current); onDocumentMoved?.(from, to) } })
  const recent = useRememberedWorkspace()
  const activateSnapshot = useCallback((next: WorkspaceSnapshot) => {
    workspaceGeneration.current += 1
    forgetHistories()
    setActivationEpoch((current) => current + 1)
    setSnapshot(next)
    recent.remember(next.path)
  }, [recent.remember, setSnapshot])
  const {
    operationFailure, operationRetryBusy, setOperationError, clearsFailureSoFar, reportGuardFailure,
    dismissOperationError, retryOperationWorkspace,
  } = useOperationFailure(runWorkspaceOperation, setSnapshot)
  const entryActions = useWorkspaceEntryActions({
    sessions, snapshotRef, setSnapshot, setActivePath, beginOpening, setOperationError, runWorkspaceOperation,
  })
  useHeldTyping(sessions, setOperationError)
  const applySnapshot = useCallback((next: WorkspaceSnapshot) => {
    activateSnapshot(next)
    sessions.setDocuments([])
    setActivePath(null)
    setOperationError(null)
  }, [activateSnapshot, sessions.setDocuments, setOperationError])
  const openWorkspace = useCallback(async () => {
    setBusyCount((current) => current + 1)
    try {
      await runWorkspaceOperation(async () => {
        const selected = await OpenWorkspace()
        await runGuarded(
          { title: t("Save changes before switching folders?"), description: t("Unsaved changes will otherwise be discarded.") },
          () => true,
          async (begin) => {
            begin()
            const active = await ActivateOpenedWorkspace(
              selected.workspace.path, selected.workspaceIdentity,
            )
            applySnapshot(active.workspace)
          },
        )
      })
    } catch (cause) {
      if (!isPickerSelectionCancelled(cause)) reportGuardFailure(cause)
    } finally {
      setBusyCount((current) => Math.max(0, current - 1))
    }
  }, [applySnapshot, reportGuardFailure, runGuarded, runWorkspaceOperation])
  const { openRecentFolder, retryRecentWorkspace } = useRecentWorkspace({
    recent, sessions, snapshotRef, applySnapshot, setBusyCount, setOperationError,
    reportGuardFailure, runGuarded, runWorkspaceOperation,
  })
  const { openDocument, openFile, closeDocument, closeDocuments } = useWorkspaceDocuments({
    sessions, workspaceGeneration, snapshotRef, setSnapshot, activateSnapshot, setActivePath, beginOpening,
    setOperationError, clearsFailureSoFar, reportGuardFailure, runWorkspaceOperation, runGuarded,
  })
  const { inspectTrashTarget, trashEntry } = useWorkspaceTrash({
    sessions, workspaceGeneration, snapshotRef, setSnapshot, setActivePath,
    setOperationError, reportGuardFailure, runWorkspaceOperation, runGuarded,
  })
  const quitApplication = useCallback(() => runGuarded(
    { title: t("Save changes before quitting?"), description: t("Unsaved changes will otherwise be discarded.") },
    () => true,
    async (begin) => { begin(); return QuitApplication() },
    // A log out is not left waiting on a drive that may never answer.
    () => void QuitCancelled(),
  ).catch((cause) => {
    void QuitCancelled()
    reportGuardFailure(cause)
  }), [reportGuardFailure, runGuarded])
  const dismissError = useCallback((issuePath?: string | null) => {
    if (issuePath) sessions.dismissSaveIssue(issuePath)
    else setOperationError(null)
  }, [sessions.dismissSaveIssue, setOperationError])
  // Only the document-save pipeline creates topology issues. Entry-operation
  // errors stay plain text, so a deleted file can never be called a folder.
  // A file gone from under a document with no edit is told in front of it only.
  const saveIssue = (activePath
    ? sessions.saveIssues.find((issue) => issue.path === activePath)
    : undefined) ?? sessions.saveIssues.find((issue) => !sessions.isGone(issue.path)) ?? null
  const relativeIssuePath = saveIssue && snapshot
    ? relativePathSegments(snapshot.path, saveIssue.path)
    : null
  const saveIssueLabel = saveIssue
    ? relativeIssuePath?.join("/") || pathName(saveIssue.path)
    : null
  const operationError = operationFailure?.message ?? null
  const actionError = operationFailure?.retryWorkspace
    ? null
    : actionErrorForSaveIssue(operationFailure, saveIssue?.path ?? null)
  const operationAlert = operationFailure && (operationFailure.retryWorkspace || (saveIssue && !actionError))
    ? [operationFailure.message, operationFailure.retryDetail].filter(Boolean).join(" ")
    : null
  const { recentWorkspace, recentRetryReady, folders, clearRecentFolders } = recent
  return {
    ...sessions, snapshot, activePath, openingPath, typingWaits, typingGoesTo, beginOpening, activationEpoch, busy: busyCount > 0,
    error: saveIssue?.message ?? operationError,
    saveIssue, saveIssueLabel,
    saveIssueBusy: saveIssue
      ? sessions.busyIssuePaths.has(saveIssue.path)
        || (saveIssue.kind === "conflict" && (!saveIssue.diskVersion || !saveIssue.diskIdentity))
      : false,
    actionError, operationAlert, operationAlertRetryable: operationFailure?.retryWorkspace === true,
    // The preview refuses links the app will not follow, and that refusal
    // belongs in the same strip as a Markdown link that pointed at nothing.
    reportActionError: setOperationError,
    operationRetryBusy, retryOperationWorkspace, unsavedAction, resolvingUnsaved,
    resolveUnsavedAction, dismissError, dismissOperationError,
    recentWorkspaceName: recentWorkspace && recentRetryReady ? pathName(recentWorkspace) : null,
    retryRecentWorkspace,
    // Without the one open now, and the one the first screen offers to retry.
    recentFolders: folders.filter((path) => path !== snapshot?.path && !(recentRetryReady && path === recentWorkspace)),
    openRecentFolder, clearRecentFolders, passThroughFolder: recent.passThrough, rememberFolder: recent.remember,
    /** The folder open now, ahead of the render that will show it. */
    snapshotRef,
    /** Behind any folder being opened or listed, and ahead of the next. */
    runWorkspaceOperation,
    openWorkspace, openDocument, openFile, activateDocument: setActivePath, closeDocument, closeDocuments,
    ...entryActions, inspectTrashTarget, trashEntry, quitApplication,
  }
}
