import { useCallback, useEffect, useRef, useState } from "react"
import {
  ActivateOpenedWorkspace, InspectEntry, OpenWorkspace, QuitApplication,
  RefreshWorkspace, ReopenWorkspace, TrashEntry,
} from "../../wailsjs/go/main/App"
import { useDocumentAutosave } from "@/hooks/use-document-autosave"
import { useDocumentSessions } from "@/hooks/use-document-sessions"
import { ActionBusy, ActionCancelled, GuardedSaveFailure, useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { useWorkspaceEntryActions } from "@/hooks/use-workspace-entry-actions"
import { useWorkspaceDocuments } from "@/hooks/use-workspace-documents"
import { useWorkspaceOperationQueue } from "@/hooks/use-workspace-operation-queue"
import { requireApplied } from "@/lib/applied-outcome"
import { requireEntryIdentity } from "@/lib/entry-identity"
import { isPermanentWorkspacePathError, isPickerSelectionCancelled } from "@/lib/native-error-contract"
import { isUnavailableWorkspaceError, mayComeBack, recentFailureMessage } from "@/lib/recent-workspace-message"
import { useDiskChanges } from "@/hooks/use-disk-changes"
import {
  actionErrorForSaveIssue, type OperationFailure, type ReportOperationFailure,
} from "@/lib/operation-failure"
import { shortenName } from "@/lib/display-name"
import { isSameOrDescendant, pathName, relativePathSegments } from "@/lib/remap-path"
import { findWorkspaceEntry, patchWorkspaceEntryIdentity, workspaceEntries } from "@/lib/workspace-snapshot"
import type { TrashTarget, WorkspaceEntry, WorkspaceSnapshot } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"
export type { Conflict } from "@/hooks/use-document-sessions"
export type { UnsavedAction } from "@/hooks/use-unsaved-guard"
const recentWorkspaceKey = "mdwn.recent-workspace"
// Written while the remembered folder is being reopened and removed when that
// settles, so a run that ended in the middle of one leaves it behind.
const reopeningKey = "mdwn.reopening"
export function useWorkspace() {
  const [snapshot, setSnapshotState] = useState<WorkspaceSnapshot | null>(null)
  const [activePath, setActivePath] = useState<string | null>(null)
  const [busyCount, setBusyCount] = useState(0)
  const [operationFailure, setOperationFailure] = useState<OperationFailure | null>(null)
  const [operationRetryBusy, setOperationRetryBusy] = useState(false)
  const operationRetrying = useRef(false)
  const [recentWorkspace, setRecentWorkspace] = useState(() => localStorage.getItem(recentWorkspaceKey))
  // What the previous run left, read once at mount and before this run writes
  // any of its own. Read live instead, the effect running a second time - which
  // React does in development, and a changed dependency does at any time - saw
  // the mark this run had just written and refused the folder it was in the
  // middle of opening. Measured in the running app: the message and the scan
  // both appeared at once.
  const [abandonedReopen] = useState(() => localStorage.getItem(reopeningKey))
  const [recentRetryReady, setRecentRetryReady] = useState(false)
  const [activationEpoch, setActivationEpoch] = useState(0)
  const snapshotRef = useRef<WorkspaceSnapshot | null>(null)
  const workspaceGeneration = useRef(0)
  const trashInspection = useRef(0)
  const runWorkspaceOperation = useWorkspaceOperationQueue()
  const setOperationError: ReportOperationFailure = useCallback((message, relatedPaths = [], options) => {
    setOperationFailure(message ? {
      message, relatedPaths, retryWorkspace: options?.retryWorkspace === true,
    } : null)
  }, [])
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
  useDiskChanges(sessions, { snapshotRef, setSnapshot, runWorkspaceOperation, onIdentityChange: recordDocumentIdentity })
  const activateSnapshot = useCallback((next: WorkspaceSnapshot) => {
    workspaceGeneration.current += 1
    setActivationEpoch((current) => current + 1)
    setSnapshot(next)
    localStorage.setItem(recentWorkspaceKey, next.path)
    setRecentWorkspace(next.path)
    setRecentRetryReady(false)
  }, [setSnapshot])
  const entryActions = useWorkspaceEntryActions({
    sessions, snapshotRef, setSnapshot, setActivePath, setOperationError, runWorkspaceOperation,
  })
  const reportGuardFailure = useCallback((cause: unknown) => {
    // The refusal's own sentence, so the strip and the dialog that also shows it
    // cannot come to say different things about one event. This used to pick
    // between two wordings of its own from whether a prompt was still on screen
    // by the time it ran, which is not what the guard actually refused on.
    if (cause instanceof ActionBusy) setOperationError(cause.message)
    else if (cause instanceof GuardedSaveFailure) setOperationError(cause.message, cause.relatedPaths)
    else if (!(cause instanceof ActionCancelled)) setOperationError(displayErrorMessage(cause))
  }, [setOperationError, unsavedAction])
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
          { title: "Save changes before switching folders?", description: "Unsaved changes will otherwise be discarded." },
          () => true,
          async () => {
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
  const handleRecentFailure = useCallback((cause: unknown) => {
    if (isPermanentWorkspacePathError(cause)) {
      localStorage.removeItem(recentWorkspaceKey)
      setRecentWorkspace(null)
      setRecentRetryReady(false)
    } else {
      // Offered again for this session either way; remembered past it only
      // where the folder may come back, so a deleted one is asked about once.
      if (isUnavailableWorkspaceError(cause) && recentWorkspace && !mayComeBack(recentWorkspace)) {
        localStorage.removeItem(recentWorkspaceKey)
      }
      setRecentRetryReady(true)
    }
    setOperationError(recentFailureMessage(cause, recentWorkspace))
  }, [recentWorkspace, setOperationError])
  // Counted as busy, like picking a folder and like pressing Retry, which is the
  // whole of what the empty screen has to go on. Without it that screen showed
  // "Open folder" - the words for no folder being open - while a folder was
  // being opened: measured in the running app on 28,800 documents, over 76
  // seconds of it, with nothing said, nothing to stop it, and a button that
  // would happily start a second one. This is the third way in and the one
  // every launch takes.
  useEffect(() => {
    if (!recentWorkspace || snapshotRef.current) return
    // A mark left from the last run means that run began opening this folder and
    // never finished. Doing it again would spend the session the same way, and
    // there is no way out of it from here: measured in the running app with the
    // filesystem root remembered, the scan runs at 58 to 75 per cent of a core,
    // every control on the screen is disabled while it does, and a relaunch
    // starts it over - so the folder can only be changed from outside the app.
    // Offered rather than opened, once, and the mark is dropped so choosing it
    // again behaves like any other folder.
    if (abandonedReopen === recentWorkspace) {
      localStorage.removeItem(reopeningKey)
      setRecentRetryReady(true)
      setOperationError(
        `\u201C${shortenName(pathName(recentWorkspace))}\u201D did not finish opening last time, `
        + "so MDWN has not opened it again. Choose it to try once more, or open a different folder.",
      )
      return
    }
    let cancelled = false
    setBusyCount((current) => current + 1)
    localStorage.setItem(reopeningKey, recentWorkspace)
    runWorkspaceOperation(async () => {
      const next = await ReopenWorkspace(recentWorkspace)
      if (!cancelled && !snapshotRef.current && !sessions.documentsRef.current.length) applySnapshot(next)
    }).catch((cause) => {
      if (!cancelled) handleRecentFailure(cause)
    }).finally(() => {
      // Only when it settled. A run that ends before this leaves the mark, which
      // is the whole point of it.
      localStorage.removeItem(reopeningKey)
      setBusyCount((current) => Math.max(0, current - 1))
    })
    return () => { cancelled = true }
  }, [abandonedReopen, applySnapshot, handleRecentFailure, recentWorkspace, runWorkspaceOperation, sessions.documentsRef, setOperationError])
  const retryRecentWorkspace = useCallback(async () => {
    if (!recentWorkspace) return
    setBusyCount((current) => current + 1)
    // The offer stays up while the attempt runs. Withdrawing it here removed the
    // button from the page and a failure put a new one back, so the reader's
    // focus went with the old node - and the offer blinked out and in for no
    // reason. The button is already disabled while busy, which is what stops a
    // second press.
    // Marked like the automatic attempt, because it is the same folder and the
    // same scan: a retry can hang exactly as that did. Marked only there, a hung
    // retry left nothing behind and the launch after it opened the folder again
    // and hung again - the protection alternated instead of holding.
    localStorage.setItem(reopeningKey, recentWorkspace)
    try {
      const next = await runWorkspaceOperation(() => ReopenWorkspace(recentWorkspace))
      applySnapshot(next)
    } catch (cause) {
      handleRecentFailure(cause)
    } finally {
      localStorage.removeItem(reopeningKey)
      setBusyCount((current) => Math.max(0, current - 1))
    }
  }, [applySnapshot, handleRecentFailure, recentWorkspace, runWorkspaceOperation])
  const { openDocument, openFile, closeDocument } = useWorkspaceDocuments({
    sessions, workspaceGeneration, snapshotRef, setSnapshot, activateSnapshot, setActivePath,
    setOperationError, reportGuardFailure, runWorkspaceOperation, runGuarded,
  })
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
      const cause = new Error("The item is no longer in this workspace.")
      setOperationError(cause.message)
      throw cause
    }
    const assertCurrentWorkspace = () => {
      const current = snapshotRef.current
      const unchanged = workspaceGeneration.current === workspaceAtStart
        && current?.path === originalSnapshot?.path
      if (!unchanged) throw new Error("The workspace changed before the item could be moved to Trash.")
    }
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
    try { assertCurrentWorkspace() } catch (cause) { reportGuardFailure(cause); throw cause }
    return runGuarded(
    { title: "Save changes before moving to Trash?", description: "Open documents inside this item have unsaved changes." },
    (document) => isSameOrDescendant(document.path, path),
    async () => {
      const result = await runWorkspaceOperation(async () => {
        assertCurrentWorkspace()
        const moved = requireApplied(await TrashEntry(path, expectedIdentity), "Move to Trash")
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
  }, [reportGuardFailure, runGuarded, runWorkspaceOperation, sessions.removeDocuments, setOperationError, setSnapshot])
  const quitApplication = useCallback(() => runGuarded(
    { title: "Save changes before quitting?", description: "Unsaved changes will otherwise be discarded." },
    () => true,
    async () => QuitApplication(),
  ).catch((cause) => {
    reportGuardFailure(cause)
  }), [reportGuardFailure, runGuarded])
  const dismissError = useCallback((issuePath?: string | null) => {
    if (issuePath) sessions.dismissSaveIssue(issuePath)
    else setOperationError(null)
  }, [sessions.dismissSaveIssue, setOperationError])
  const dismissOperationError = useCallback(() => setOperationError(null), [setOperationError])
  const retryOperationWorkspace = useCallback(async () => {
    const failure = operationFailure
    if (!failure?.retryWorkspace || operationRetrying.current) return
    operationRetrying.current = true
    setOperationRetryBusy(true)
    try {
      const refreshed = await runWorkspaceOperation(() => RefreshWorkspace())
      setSnapshot(refreshed)
      setOperationError(null)
    } catch (cause) {
      setOperationFailure({ ...failure, retryDetail: displayErrorMessage(cause) })
    } finally {
      operationRetrying.current = false
      setOperationRetryBusy(false)
    }
  }, [operationFailure, runWorkspaceOperation, setOperationError, setSnapshot])
  // Only the document-save pipeline creates topology issues. Entry-operation
  // errors stay plain text, so a deleted file can never be called a folder.
  const saveIssue = (activePath
    ? sessions.saveIssues.find((issue) => issue.path === activePath)
    : undefined) ?? sessions.saveIssues[0] ?? null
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
  return {
    ...sessions, snapshot, activePath, activationEpoch, busy: busyCount > 0,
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
    openWorkspace, openDocument, openFile, activateDocument: setActivePath, closeDocument,
    ...entryActions, inspectTrashTarget, trashEntry, quitApplication,
  }
}
