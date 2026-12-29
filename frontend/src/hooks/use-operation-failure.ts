import { useCallback, useRef, useState } from "react"

import { RefreshWorkspace } from "../../wailsjs/go/main/App"
import { ActionBusy, ActionCancelled, GuardedSaveFailure } from "@/hooks/use-unsaved-guard"
import { displayErrorMessage } from "@/lib/go-error-message"
import type { OperationFailure, ReportOperationFailure } from "@/lib/operation-failure"
import type { WorkspaceSnapshot } from "@/types"

/** What went wrong with the last thing asked of the workspace, as the strip
    under the window bar tells it, and reading the folder again where that is
    what would put it right. */
export function useOperationFailure(
  runWorkspaceOperation: <T>(operation: () => Promise<T>) => Promise<T>,
  setSnapshot: (next: WorkspaceSnapshot) => void,
) {
  const [operationFailure, setOperationFailure] = useState<OperationFailure | null>(null)
  const [operationRetryBusy, setOperationRetryBusy] = useState(false)
  const operationRetrying = useRef(false)
  const told = useRef(0)
  const setOperationError: ReportOperationFailure = useCallback((message, relatedPaths = [], options) => {
    if (message) told.current += 1
    setOperationFailure(message ? {
      message, relatedPaths, retryWorkspace: options?.retryWorkspace === true,
    } : null)
  }, [])
  /** Clears what stands there now, once the caller has succeeded. Not what is
      told in the meantime: a drag refused while a file was being opened has
      nothing else to say so. */
  const clearsFailureSoFar = useCallback(() => {
    const before = told.current
    return () => { if (told.current === before) setOperationError(null) }
  }, [setOperationError])
  const reportGuardFailure = useCallback((cause: unknown) => {
    // The refusal's own sentence, so the strip and the dialog that also shows it
    // cannot come to say different things about one event. This used to pick
    // between two wordings of its own from whether a prompt was still on screen
    // by the time it ran, which is not what the guard actually refused on.
    if (cause instanceof ActionBusy) setOperationError(cause.message)
    else if (cause instanceof GuardedSaveFailure) setOperationError(cause.message, cause.relatedPaths)
    else if (!(cause instanceof ActionCancelled)) setOperationError(displayErrorMessage(cause))
  }, [setOperationError])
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
  return {
    operationFailure, operationRetryBusy, setOperationError, clearsFailureSoFar, reportGuardFailure,
    dismissOperationError, retryOperationWorkspace,
  }
}
