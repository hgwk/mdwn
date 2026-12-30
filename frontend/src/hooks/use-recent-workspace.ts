import { useCallback, useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import { ReopenWorkspace } from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import { useRecentFolders } from "@/hooks/use-recent-folders"
import type { useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { shortenName } from "@/lib/display-name"
import { isPermanentWorkspacePathError } from "@/lib/native-error-contract"
import type { ReportOperationFailure } from "@/lib/operation-failure"
import { goneFolderMessage, isUnavailableWorkspaceError, mayComeBack, recentFailureMessage } from "@/lib/recent-workspace-message"
import { pathName } from "@/lib/remap-path"
import type { WorkspaceSnapshot } from "@/types"
import { t } from "@/lib/i18n"

const recentWorkspaceKey = "mdwn.recent-workspace"
// Written while the remembered folder is being reopened and removed when that
// settles, so a run that ended in the middle of one leaves it behind.
const reopeningKey = "mdwn.reopening"

/** The folder open last and the folders opened before it, between launches. */
export function useRememberedWorkspace() {
  const [recentWorkspace, setRecentWorkspace] = useState(() => localStorage.getItem(recentWorkspaceKey))
  // What the previous run left, read once at mount and before this run writes
  // any of its own. Read live instead, the effect running a second time - which
  // React does in development, and a changed dependency does at any time - saw
  // the mark this run had just written and refused the folder it was in the
  // middle of opening. Measured in the running app: the message and the scan
  // both appeared at once.
  const [abandonedReopen] = useState(() => localStorage.getItem(reopeningKey))
  const [recentRetryReady, setRecentRetryReady] = useState(false)
  const { folders, remember: rememberFolder, forget: forgetFolder, clear: clearRecentFolders } = useRecentFolders()
  const remember = useCallback((path: string) => {
    localStorage.setItem(recentWorkspaceKey, path)
    rememberFolder(path)
    setRecentWorkspace(path)
    setRecentRetryReady(false)
  }, [rememberFolder])
  /** A folder a command took the reader to is not one they chose: the next
      launch opens their own, and the other is not among the recent ones. */
  const passThrough = useCallback((own: string, visited?: string) => {
    localStorage.setItem(recentWorkspaceKey, own)
    setRecentWorkspace(own)
    if (visited) forgetFolder(visited)
  }, [forgetFolder])
  return {
    recentWorkspace, setRecentWorkspace, abandonedReopen, recentRetryReady, setRecentRetryReady,
    folders, forgetFolder, clearRecentFolders, remember, passThrough,
  }
}

interface RecentWorkspaceOptions {
  recent: ReturnType<typeof useRememberedWorkspace>
  sessions: Pick<ReturnType<typeof useDocumentSessions>, "documentsRef">
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  applySnapshot: (next: WorkspaceSnapshot) => void
  setBusyCount: Dispatch<SetStateAction<number>>
  setOperationError: ReportOperationFailure
  reportGuardFailure: (cause: unknown) => void
  runGuarded: ReturnType<typeof useUnsavedGuard>["runGuarded"]
  runWorkspaceOperation: <T>(operation: () => Promise<T>) => Promise<T>
}

/** Opening a folder that was open before: the last one at launch, that one
    again when it would not open, and any other the reader chooses. */
export function useRecentWorkspace({
  recent, sessions, snapshotRef, applySnapshot, setBusyCount, setOperationError,
  reportGuardFailure, runGuarded, runWorkspaceOperation,
}: RecentWorkspaceOptions) {
  const { recentWorkspace, setRecentWorkspace, abandonedReopen, setRecentRetryReady, forgetFolder } = recent
  const openRecentFolder = useCallback(async (path: string) => {
    setBusyCount((current) => current + 1)
    try {
      await runWorkspaceOperation(() => runGuarded(
        { title: t("Save changes before switching folders?"), description: t("Unsaved changes will otherwise be discarded.") },
        () => true,
        async (begin) => { begin(); applySnapshot(await ReopenWorkspace(path)) },
      ))
    } catch (cause) {
      const unavailable = isUnavailableWorkspaceError(cause)
      if (isPermanentWorkspacePathError(cause) || (unavailable && !mayComeBack(path))) forgetFolder(path)
      if (unavailable) setOperationError(goneFolderMessage(path))
      else reportGuardFailure(cause)
    } finally {
      setBusyCount((current) => Math.max(0, current - 1))
    }
  }, [applySnapshot, forgetFolder, reportGuardFailure, runGuarded, runWorkspaceOperation, setOperationError])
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
        t("“{name}” did not finish opening last time, so MDWN has not opened it again. Choose it to try once more, or open a different folder.", { name: shortenName(pathName(recentWorkspace)) }),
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
  return { openRecentFolder, retryRecentWorkspace }
}
