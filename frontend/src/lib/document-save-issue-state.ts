import type { DocumentSaveIssue } from "@/lib/document-save-issue"
import { remapPath } from "@/lib/remap-path"

export function visibleDocumentSaveIssues(
  issues: Map<string, DocumentSaveIssue>, dismissed: Set<string>,
): DocumentSaveIssue[] {
  return [...issues.values()].filter((issue) => !dismissed.has(issue.path))
}

export function remapDocumentSaveIssues(
  issues: Map<string, DocumentSaveIssue>, oldPath: string, newPath: string, isDir: boolean,
): Map<string, DocumentSaveIssue> {
  const remapped = new Map<string, DocumentSaveIssue>()
  for (const [path, issue] of issues) {
    const nextPath = remapPath(path, oldPath, newPath, isDir)
    remapped.set(nextPath, nextPath === path ? issue : { ...issue, path: nextPath })
  }
  return remapped
}

export function remapDismissedSaveIssues(
  dismissed: Set<string>, oldPath: string, newPath: string, isDir: boolean,
): Set<string> {
  return new Set([...dismissed].map((path) => remapPath(path, oldPath, newPath, isDir)))
}
