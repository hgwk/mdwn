import { useCallback, useRef, useState, type MutableRefObject } from "react"

import { ReadDocument, SaveDocument } from "../../wailsjs/go/main/App"
import type { PersistedDocument } from "@/lib/document-discard-baseline"
import { remapPath } from "@/lib/remap-path"
import {
  attachVerifiedDisk,
  classifyDocumentSaveFailure,
  isRetryableDocumentSaveIssue,
  type DocumentSaveIssue,
} from "@/lib/document-save-issue"
import type { DocumentSession } from "@/types"

export interface Conflict {
  path: string
  diskContent: string
  diskVersion: string
  diskIdentity: string
}

type CurrentCheck = () => boolean
type ReplaceDocuments = (change: (current: DocumentSession[]) => DocumentSession[]) => DocumentSession[]
type EnqueueSave = (path: string, task: (isCurrent: CurrentCheck) => Promise<boolean>) => Promise<boolean>
type SuspendSaves = (paths: string[]) => Promise<() => void>

interface RecoveryOptions {
  documentsRef: MutableRefObject<DocumentSession[]>
  persisted: MutableRefObject<Map<string, PersistedDocument>>
  localWrites: MutableRefObject<Map<string, number>>
  issues: MutableRefObject<Map<string, DocumentSaveIssue>>
  dismissedIssues: MutableRefObject<Set<string>>
  replaceDocuments: ReplaceDocuments
  enqueueSave: EnqueueSave
  suspendAndWaitForSaves: SuspendSaves
  refreshSaveState: () => void
  sessionIdForPath: (path: string) => number | undefined
  onIdentityChange: (path: string, identity?: string) => void
}

export function useDocumentRecovery(options: RecoveryOptions) {
  const {
    documentsRef, persisted, localWrites, issues, dismissedIssues,
    replaceDocuments, enqueueSave, suspendAndWaitForSaves, refreshSaveState, sessionIdForPath,
    onIdentityChange,
  } = options
  const [busyIssuePaths, setBusyIssuePaths] = useState<ReadonlySet<string>>(() => new Set())
  const resolvingIssues = useRef(new Set<string>())

  const publishIssue = useCallback((issue: DocumentSaveIssue) => {
    issues.current.set(issue.path, issue)
    dismissedIssues.current.delete(issue.path)
    refreshSaveState()
  }, [dismissedIssues, issues, refreshSaveState])
  const clearIssue = useCallback((path: string) => {
    issues.current.delete(path)
    dismissedIssues.current.delete(path)
    refreshSaveState()
  }, [dismissedIssues, issues, refreshSaveState])
  const beginIssueAction = useCallback((path: string) => {
    if (resolvingIssues.current.has(path)) return false
    resolvingIssues.current.add(path)
    setBusyIssuePaths((current) => new Set(current).add(path))
    return true
  }, [])
  const finishIssueAction = useCallback((path: string) => {
    resolvingIssues.current.delete(path)
    setBusyIssuePaths((current) => {
      const next = new Set(current)
      next.delete(path)
      return next
    })
  }, [])

  const recordSaveFailure = useCallback(async (path: string, cause: unknown, isCurrent: CurrentCheck) => {
    if (!isCurrent()) return
    const issue = classifyDocumentSaveFailure(path, cause)
    publishIssue(issue)
    if (issue.kind === "read-only") {
      replaceDocuments((current) => current.map((document) => document.path === path
        ? document.readOnly ? document : { ...document, readOnly: true }
        : document))
    }
    if (issue.kind !== "conflict") return
    try {
      const disk = await ReadDocument(path)
      if (!isCurrent() || issues.current.get(path) !== issue) return
      persisted.current.set(path, disk)
      publishIssue(attachVerifiedDisk(issue, disk))
    } catch (readCause) {
      if (!isCurrent() || issues.current.get(path) !== issue) return
      publishIssue(classifyDocumentSaveFailure(path, readCause))
    }
  }, [issues, persisted, publishIssue, replaceDocuments])

  const writeMine = useCallback(async (
    path: string, mine: DocumentSession, expectedVersion: string,
    expectedIdentity: string, isCurrent: CurrentCheck,
  ) => {
    try {
      const saved = await SaveDocument(path, mine.content, expectedVersion, expectedIdentity)
      if (!isCurrent()) return false
      onIdentityChange(path, saved.identity)
      persisted.current.set(path, {
        path, content: mine.content, version: saved.version, identity: saved.identity,
      })
      localWrites.current.set(path, (localWrites.current.get(path) ?? 0) + 1)
      replaceDocuments((current) => current.map((document) => document.path === path
        ? {
            ...document, version: saved.version, identity: saved.identity,
            dirty: document.content !== mine.content, readOnly: false,
          }
        : document))
      clearIssue(path)
      return true
    } catch (cause) {
      if (!isCurrent()) return false
      await recordSaveFailure(path, cause, isCurrent)
      return false
    }
  }, [clearIssue, localWrites, onIdentityChange, persisted, recordSaveFailure, replaceDocuments])

  const resolveConflict = useCallback(async (path: string, choice: "keepMine" | "useDisk") => {
    const issue = issues.current.get(path)
    const sessionId = sessionIdForPath(path)
    if (issue?.kind !== "conflict" || !issue.diskVersion || !issue.diskIdentity || !sessionId || !beginIssueAction(path)) return
    try {
      if (choice === "useDisk") {
        const resume = await suspendAndWaitForSaves([path])
        let sessionAtRead: DocumentSession | undefined
        try {
          if (issues.current.get(path) !== issue || sessionIdForPath(path) !== sessionId) return
          sessionAtRead = documentsRef.current.find((document) => document.path === path)
          if (!sessionAtRead) return
          const disk = await ReadDocument(path)
          const currentSession = documentsRef.current.find((document) => document.path === path)
          if (issues.current.get(path) !== issue || sessionIdForPath(path) !== sessionId || currentSession !== sessionAtRead) return
          onIdentityChange(path, disk.identity)
          persisted.current.set(path, disk)
          replaceDocuments((current) => current.map((document) => document.path === path
            ? { ...document, ...disk, dirty: false }
            : document))
          clearIssue(path)
        } catch (cause) {
          await recordSaveFailure(path, cause, () => sessionIdForPath(path) === sessionId
            && issues.current.get(path) === issue
            && documentsRef.current.find((document) => document.path === path) === sessionAtRead)
        } finally {
          resume()
        }
        return
      }
      const mine = documentsRef.current.find((document) => document.path === path)
      if (!mine) return
      await enqueueSave(path, (isCurrent) => {
        if (!isCurrent() || sessionIdForPath(path) !== sessionId || issues.current.get(path) !== issue) return Promise.resolve(false)
        return writeMine(path, mine, issue.diskVersion!, issue.diskIdentity!, isCurrent)
      })
    } finally {
      finishIssueAction(path)
      refreshSaveState()
    }
  }, [beginIssueAction, clearIssue, documentsRef, enqueueSave, finishIssueAction, issues, onIdentityChange, persisted, recordSaveFailure, refreshSaveState, replaceDocuments, sessionIdForPath, suspendAndWaitForSaves, writeMine])

  const restoreDocument = useCallback(async (path: string) => {
    const issue = issues.current.get(path)
    const sessionId = sessionIdForPath(path)
    if (issue?.kind !== "missing" || !sessionId || !beginIssueAction(path)) return
    try {
      const mine = documentsRef.current.find((document) => document.path === path)
      if (!mine) return
      await enqueueSave(path, async (isCurrent) => {
        if (!isCurrent() || sessionIdForPath(path) !== sessionId || issues.current.get(path) !== issue) return false
        try {
          const disk = await ReadDocument(path)
          if (!isCurrent()) return false
          persisted.current.set(path, disk)
          publishIssue(attachVerifiedDisk({
            path, kind: "conflict", message: "A file exists at this path again.",
            detail: "A file exists there again.",
          }, disk))
          return false
        } catch (readCause) {
          if (!isCurrent()) return false
          const readIssue = classifyDocumentSaveFailure(path, readCause)
          if (readIssue.kind !== "missing") {
            publishIssue(readIssue)
            return false
          }
        }
        return writeMine(path, mine, "", "", isCurrent)
      })
    } finally {
      finishIssueAction(path)
      refreshSaveState()
    }
  }, [beginIssueAction, documentsRef, enqueueSave, finishIssueAction, issues, persisted, publishIssue, refreshSaveState, sessionIdForPath, writeMine])

  const retryDocument = useCallback(async (path: string) => {
    const issue = issues.current.get(path)
    const sessionId = sessionIdForPath(path)
    if (!issue || !sessionId || !isRetryableDocumentSaveIssue(issue.kind) || !beginIssueAction(path)) return
    try {
      const mine = documentsRef.current.find((document) => document.path === path)
      if (!mine) return
      await enqueueSave(path, (isCurrent) => {
        if (!isCurrent() || sessionIdForPath(path) !== sessionId || issues.current.get(path) !== issue) return Promise.resolve(false)
        return writeMine(path, mine, mine.version, mine.identity ?? "", isCurrent)
      })
    } finally {
      finishIssueAction(path)
      refreshSaveState()
    }
  }, [beginIssueAction, documentsRef, enqueueSave, finishIssueAction, issues, refreshSaveState, sessionIdForPath, writeMine])

  const remapRecoveryPaths = useCallback((oldPath: string, newPath: string, isDir: boolean) => {
    for (const path of resolvingIssues.current) {
      if (remapPath(path, oldPath, newPath, isDir) !== path) resolvingIssues.current.delete(path)
    }
    setBusyIssuePaths((current) => new Set(
      [...current].filter((path) => remapPath(path, oldPath, newPath, isDir) === path),
    ))
  }, [])
  const retainRecoveryPaths = useCallback((retained: Set<string>) => {
    for (const path of issues.current.keys()) if (!retained.has(path)) issues.current.delete(path)
    for (const path of resolvingIssues.current) if (!retained.has(path)) resolvingIssues.current.delete(path)
    setBusyIssuePaths((current) => new Set([...current].filter((path) => retained.has(path))))
  }, [issues])
  const resetRecoveryState = useCallback(() => {
    resolvingIssues.current.clear()
    setBusyIssuePaths(new Set())
  }, [])

  const issueValues = [...issues.current.values()]
  const conflictIssue = issueValues.find((issue) => (
    issue.kind === "conflict" && issue.diskContent !== undefined
      && issue.diskVersion && issue.diskIdentity
  ))
  return {
    conflict: conflictIssue ? {
      path: conflictIssue.path, diskContent: conflictIssue.diskContent!,
      diskVersion: conflictIssue.diskVersion!, diskIdentity: conflictIssue.diskIdentity!,
    } : null,
    missingPath: issueValues.find((issue) => issue.kind === "missing")?.path ?? null,
    busyIssuePaths,
    recordSaveFailure, resolveConflict, restoreDocument, retryDocument,
    remapRecoveryPaths, retainRecoveryPaths, resetRecoveryState,
  }
}
