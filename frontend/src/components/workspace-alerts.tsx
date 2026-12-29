import { OperationAlert } from "@/components/operation-alert"
import { SaveAlert } from "@/components/save-alert"
import type { useKeepBoth } from "@/hooks/use-keep-both"
import type { useWorkspace } from "@/hooks/use-workspace"
import type { DocumentSession } from "@/types"

interface WorkspaceAlertsProps {
  workspace: ReturnType<typeof useWorkspace>
  activeDocument: DocumentSession | undefined
  both: Pick<ReturnType<typeof useKeepBoth>, "offer" | "removes" | "preview">
  /** Dismissing a strip takes the button just pressed out of the page, and the
      focus with it; the caller hands it back to the document. */
  onDismissed: () => void
}

/** The two strips under the window bar: one for saving, one for the folder. */
export function WorkspaceAlerts({ workspace, activeDocument, both, onDismissed }: WorkspaceAlertsProps) {
  return (
    <>
      <SaveAlert
        issue={workspace.saveIssue}
        issueLabel={workspace.saveIssueLabel}
        actionError={workspace.actionError}
        readOnlyName={activeDocument?.readOnly ? activeDocument.name : null}
        busy={workspace.saveIssueBusy}
        both={both.offer}
        removes={both.removes}
        onPreviewBoth={both.preview}
        onResolve={(path, choice) => void workspace.resolveConflict(path, choice)}
        onRestore={(path) => void workspace.restoreDocument(path)}
        onRetry={(path) => void workspace.retryDocument(path)}
        onDismiss={(path) => { onDismissed(); workspace.dismissError(path) }}
      />
      <OperationAlert message={workspace.operationAlert} retryable={workspace.operationAlertRetryable} busy={workspace.operationRetryBusy} onRetry={() => void workspace.retryOperationWorkspace()} onDismiss={() => { onDismissed(); workspace.dismissOperationError() }} />
    </>
  )
}
