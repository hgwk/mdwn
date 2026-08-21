export interface OperationFailure {
  message: string
  relatedPaths: readonly string[]
  retryWorkspace: boolean
  retryDetail?: string
}

export interface OperationFailureOptions { retryWorkspace?: boolean }
export type ReportOperationFailure = (
  message: string | null,
  relatedPaths?: readonly string[],
  options?: OperationFailureOptions,
) => void

export function actionErrorForSaveIssue(
  failure: OperationFailure | null,
  issuePath: string | null,
): string | null {
  if (!failure) return null
  if (!issuePath) return failure.message
  return failure.relatedPaths.includes(issuePath) ? failure.message : null
}
