import { useCallback, useRef, useState } from "react"
import { SaveDocument } from "../../wailsjs/go/main/App"
import { useDocumentRecovery } from "@/hooks/use-document-recovery"
import { captureDiscardBaselines, remapDiscardBaselines, type DiscardBaseline, type PathRemap, type PersistedDocument } from "@/lib/document-discard-baseline"
import type { DocumentSaveIssue } from "@/lib/document-save-issue"
import { remapDismissedSaveIssues, remapDocumentSaveIssues, visibleDocumentSaveIssues } from "@/lib/document-save-issue-state"
import { pathName, remapPath, remapPathMap } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"
import { discardRefusedMessage } from "@/lib/guarded-save-message"
export type { Conflict } from "@/hooks/use-document-recovery"
export type { PersistedDocument } from "@/lib/document-discard-baseline"
interface SaveSuspension { paths: Set<string>; pendingPaths: Set<string> }
type PathSaveState = "Save failed" | "Saving…" | "Edited" | "Saved"
const ignoreIdentityChange = () => {}
export function useDocumentSessions(onIdentityChange: (path: string, identity?: string) => void = ignoreIdentityChange) {
  const [documents, setDocumentState] = useState<DocumentSession[]>([])
  const [saveState, setSaveState] = useState<PathSaveState>("Saved")
  const [saveIssues, setSaveIssues] = useState<DocumentSaveIssue[]>([])
  const documentsRef = useRef<DocumentSession[]>([])
  const savingPaths = useRef(new Set<string>())
  const suspensions = useRef(new Set<SaveSuspension>())
  const pathEpochs = useRef(new Map<string, number>())
  const persisted = useRef(new Map<string, PersistedDocument>())
  const localWrites = useRef(new Map<string, number>())
  const issues = useRef(new Map<string, DocumentSaveIssue>())
  const dismissedIssues = useRef(new Set<string>())
  const saves = useRef(new Map<string, Promise<boolean>>())
  const pathRemaps = useRef<PathRemap[]>([])
  const sessionIds = useRef(new Map<string, number>())
  const nextSessionId = useRef(0)
  const isSuspended = useCallback((path: string) => {
    for (const suspension of suspensions.current) if (suspension.paths.has(path)) return true
    return false
  }, [])
  const replaceDocuments = useCallback((change: (current: DocumentSession[]) => DocumentSession[]) => {
    const next = change(documentsRef.current)
    for (const document of next) {
      if (!sessionIds.current.has(document.path)) sessionIds.current.set(document.path, ++nextSessionId.current)
      if (!document.dirty) persisted.current.set(document.path, document)
    }
    documentsRef.current = next
    setDocumentState(next)
    return next
  }, [])
  const refreshSaveState = useCallback(() => {
    const visibleIssues = visibleDocumentSaveIssues(issues.current, dismissedIssues.current)
    if (visibleIssues.length) setSaveState("Save failed")
    else if (savingPaths.current.size) setSaveState("Saving…")
    else if (documentsRef.current.some((document) => document.dirty)) setSaveState("Edited")
    else setSaveState("Saved")
    setSaveIssues(visibleIssues)
  }, [])
  const invalidatePaths = useCallback((paths: Iterable<string>) => {
    for (const path of paths) pathEpochs.current.set(path, (pathEpochs.current.get(path) ?? 0) + 1)
  }, [])
  const enqueueSave = useCallback((path: string, task: (isCurrent: () => boolean) => Promise<boolean>) => {
    const previous = saves.current.get(path)
    const epoch = pathEpochs.current.get(path) ?? 0
    savingPaths.current.add(path)
    refreshSaveState()
    let request!: Promise<boolean>
    request = (async () => {
      if (previous) await previous
      const isCurrent = () => (pathEpochs.current.get(path) ?? 0) === epoch
      if (isSuspended(path) || !isCurrent()) return false
      return task(isCurrent)
    })().finally(() => {
      if (saves.current.get(path) === request) {
        saves.current.delete(path)
        savingPaths.current.delete(path)
      }
      refreshSaveState()
    })
    saves.current.set(path, request)
    return request
  }, [isSuspended, refreshSaveState])
  const suspendAndWaitForSaves = useCallback(async (paths: string[]) => {
    const suspension = { paths: new Set(paths), pendingPaths: new Set(paths) }
    suspensions.current.add(suspension)
    while (true) {
      const pending = [...suspension.pendingPaths]
        .map((path) => saves.current.get(path))
        .filter(Boolean) as Promise<boolean>[]
      if (!pending.length) break
      await Promise.allSettled(pending)
    }
    invalidatePaths(suspension.pendingPaths)
    return () => { suspensions.current.delete(suspension) }
  }, [invalidatePaths])
  const recovery = useDocumentRecovery({
    documentsRef, persisted, localWrites, issues, dismissedIssues,
    replaceDocuments, enqueueSave, suspendAndWaitForSaves, refreshSaveState,
    sessionIdForPath: (path) => sessionIds.current.get(path), onIdentityChange,
  })
  const setDocuments = useCallback((next: DocumentSession[]) => {
    invalidatePaths(documentsRef.current.map((document) => document.path))
    pathRemaps.current = []
    persisted.current.clear()
    localWrites.current.clear()
    issues.current.clear()
    dismissedIssues.current.clear()
    saves.current.clear()
    savingPaths.current.clear()
    suspensions.current.clear()
    sessionIds.current.clear()
    documentsRef.current = next
    for (const document of next) {
      sessionIds.current.set(document.path, ++nextSessionId.current)
      if (!document.dirty) persisted.current.set(document.path, document)
    }
    setDocumentState(next)
    recovery.resetRecoveryState()
    refreshSaveState()
  }, [invalidatePaths, recovery.resetRecoveryState, refreshSaveState])
  const removeDocuments = useCallback((matches: (document: DocumentSession) => boolean) => {
    const removed = documentsRef.current.filter(matches)
    if (!removed.length) return documentsRef.current
    invalidatePaths(removed.map((document) => document.path))
    const next = documentsRef.current.filter((document) => !matches(document))
    for (const document of removed) {
      persisted.current.delete(document.path)
      localWrites.current.delete(document.path)
      issues.current.delete(document.path)
      dismissedIssues.current.delete(document.path)
      saves.current.delete(document.path)
      savingPaths.current.delete(document.path)
      sessionIds.current.delete(document.path)
      for (const suspension of suspensions.current) {
        suspension.paths.delete(document.path)
        suspension.pendingPaths.delete(document.path)
      }
    }
    documentsRef.current = next
    setDocumentState(next)
    recovery.retainRecoveryPaths(new Set(next.map((document) => document.path)))
    refreshSaveState()
    return next
  }, [invalidatePaths, recovery.retainRecoveryPaths, refreshSaveState])
  /** Stable, because callers hold it: the comparison keys its pair on this and
      watches it in an effect, and a new function every render would run that
      effect on every keystroke. The ids live in a ref, so there is nothing to
      depend on. */
  const sessionIdForPath = useCallback((path: string) => sessionIds.current.get(path), [])
  const updateDocument = useCallback((path: string, content: string) => {
    let changed = false
    replaceDocuments((current) => {
      const next = current.map((document) => {
        if (document.path !== path || document.content === content) return document
        changed = true
        return { ...document, content, dirty: true }
      })
      return changed ? next : current
    })
    if (changed) {
      issues.current.delete(path)
      dismissedIssues.current.delete(path)
    }
    refreshSaveState()
  }, [refreshSaveState, replaceDocuments])
  const saveOnce = useCallback((path: string): Promise<boolean> => {
    const existing = saves.current.get(path)
    if (existing) return existing
    const pending = documentsRef.current.find((document) => document.path === path)
    if (!pending?.dirty || isSuspended(path)) return Promise.resolve(!pending?.dirty)
    return enqueueSave(path, async (isCurrent) => {
      try {
        const saved = await SaveDocument(path, pending.content, pending.version, pending.identity ?? "")
        if (!isCurrent()) return false
        persisted.current.set(path, { path, content: pending.content, version: saved.version, identity: saved.identity })
        localWrites.current.set(path, (localWrites.current.get(path) ?? 0) + 1)
        replaceDocuments((current) => current.map((document) => document.path === path
          ? { ...document, version: saved.version, identity: saved.identity,
              dirty: document.content !== pending.content, readOnly: false }
          : document))
        issues.current.delete(path)
        dismissedIssues.current.delete(path)
        return true
      } catch (cause) {
        if (!isCurrent()) return false
        await recovery.recordSaveFailure(path, cause, isCurrent)
        return false
      }
    })
  }, [enqueueSave, isSuspended, recovery.recordSaveFailure, replaceDocuments])
  const saveDocument = useCallback(async (path: string) => {
    while (documentsRef.current.some((document) => document.path === path && document.dirty)) {
      if (!(await saveOnce(path))) return false
    }
    return true
  }, [saveOnce])
  const saveDocuments = useCallback(async (paths: string[]) =>
    (await Promise.all([...new Set(paths)].map(saveDocument))).every(Boolean), [saveDocument])
  const saveMatching = useCallback((matches: (document: DocumentSession) => boolean) =>
    saveDocuments(documentsRef.current.filter(matches).map((document) => document.path)), [saveDocuments])
  const settleMatching = useCallback(async (matches: (document: DocumentSession) => boolean) => {
    const outstanding = () => documentsRef.current.some((document) => matches(document) && document.dirty)
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!(await saveMatching(matches))) return false
      if (!outstanding()) return true
    }
    return !outstanding()
  }, [saveMatching])

  const remapSessionPaths = useCallback((oldPath: string, newPath: string, isDir: boolean) => {
    pathRemaps.current.push({ oldPath, newPath, isDir })
    const activeOldPaths = [...saves.current.keys()].filter((path) => remapPath(path, oldPath, newPath, isDir) !== path)
    invalidatePaths(activeOldPaths)
    remapPathMap(localWrites.current, oldPath, newPath, isDir)
    remapPathMap(sessionIds.current, oldPath, newPath, isDir)
    issues.current = remapDocumentSaveIssues(issues.current, oldPath, newPath, isDir)
    dismissedIssues.current = remapDismissedSaveIssues(dismissedIssues.current, oldPath, newPath, isDir)
    for (const suspension of suspensions.current) {
      const originalPaths = [...suspension.paths]
      for (const path of originalPaths) {
        const nextPath = remapPath(path, oldPath, newPath, isDir)
        if (nextPath === path) continue
        suspension.paths.delete(path)
        suspension.paths.add(nextPath)
        suspension.pendingPaths.add(nextPath)
      }
    }
    const nextPersisted = new Map<string, PersistedDocument>()
    for (const [path, document] of persisted.current) {
      const nextPath = remapPath(path, oldPath, newPath, isDir)
      nextPersisted.set(nextPath, { ...document, path: nextPath })
    }
    persisted.current = nextPersisted
    replaceDocuments((current) => current.map((document) => {
      const path = remapPath(document.path, oldPath, newPath, isDir)
      return path === document.path ? document : { ...document, path, name: pathName(path) }
    }))
    recovery.remapRecoveryPaths(oldPath, newPath, isDir)
    refreshSaveState()
  }, [invalidatePaths, recovery.remapRecoveryPaths, refreshSaveState, replaceDocuments])
  const capturePersisted = useCallback((paths: string[]) => captureDiscardBaselines(
    paths, persisted.current, localWrites.current, sessionIds.current, pathRemaps.current.length,
  ), [])
  const suspendAndRollbackSaves = useCallback(async (baseline: (DiscardBaseline | undefined)[]) => {
    const currentBaseline = remapDiscardBaselines(baseline, pathRemaps.current)
    const paths = currentBaseline.flatMap((document) => document ? [document.path] : [])
    // These three refusals are the reader's sentences, not notes to whoever
    // maintains this: both surfaces that show a discard failure render
    // displayErrorMessage(cause). See lib/guarded-save-message.
    if (paths.length !== baseline.length) throw new Error(discardRefusedMessage("no-baseline"))
    const sessionsMatch = () => (currentBaseline as DiscardBaseline[]).every(
      (document) => sessionIds.current.get(document.path) === document.sessionId,
    )
    const replaced = () => new Error(discardRefusedMessage("replaced", pathName(paths[0] ?? "")))
    if (!sessionsMatch()) throw replaced()
    const resume = await suspendAndWaitForSaves(paths)
    // Checked again after the await: the session can be replaced while the saves
    // are settling.
    if (!sessionsMatch()) {
      resume()
      throw replaced()
    }
    let rollbackPath = paths[0] ?? "discard"
    try {
      for (const original of currentBaseline as DiscardBaseline[]) {
        rollbackPath = original.path
        const current = persisted.current.get(original.path)
        if (!current || (localWrites.current.get(original.path) ?? 0) === original.localWrites) continue
        if (current.content === original.content) continue
        const restored = await SaveDocument(original.path, original.content, current.version, current.identity ?? "")
        persisted.current.set(original.path, { ...original, version: restored.version, identity: restored.identity })
        localWrites.current.set(original.path, (localWrites.current.get(original.path) ?? 0) + 1)
        replaceDocuments((documents) => documents.map((document) => document.path === original.path
          ? { ...document, version: restored.version, identity: restored.identity,
              dirty: document.content !== original.content }
          : document))
      }
      invalidatePaths(paths)
      return resume
    } catch (cause) {
      await recovery.recordSaveFailure(
        rollbackPath,
        cause,
        () => documentsRef.current.some((document) => document.path === rollbackPath),
      )
      resume()
      throw cause
    }
  }, [invalidatePaths, recovery.recordSaveFailure, replaceDocuments, suspendAndWaitForSaves])
  const saveStateForPath = useCallback((path: string): PathSaveState => {
    if (issues.current.has(path) && !dismissedIssues.current.has(path)) return "Save failed"
    if (savingPaths.current.has(path)) return "Saving…"
    if (documentsRef.current.some((document) => document.path === path && document.dirty)) return "Edited"
    return "Saved"
  }, [])
  const dismissSaveIssue = useCallback((path: string) => {
    if (issues.current.has(path)) dismissedIssues.current.add(path)
    refreshSaveState()
  }, [refreshSaveState])
  const saveFailures = Object.fromEntries(saveIssues.map((issue) => [issue.path, issue.message]))
  const hasSaveIssue = useCallback((path: string) => issues.current.has(path), [])

  return {
    documents, documentsRef, setDocuments, removeDocuments, replaceDocuments, updateDocument,
    /** Which open document this is, as opposed to which path it currently has.
        The editor is keyed on it, so it must survive a rename - remapSessionPaths
        moves it - and must never be handed to a different document. */
    sessionIdForPath,
    saveDocument, saveDocuments, saveMatching, settleMatching, saveOnce, suspendAndWaitForSaves,
    remapSessionPaths, capturePersisted, suspendAndRollbackSaves, saveState, saveStateForPath,
    saveFailures, saveIssues, dismissSaveIssue, hasSaveIssue,
    conflict: recovery.conflict, missingPath: recovery.missingPath, resolveConflict: recovery.resolveConflict,
    restoreDocument: recovery.restoreDocument,
    retryDocument: recovery.retryDocument, busyIssuePaths: recovery.busyIssuePaths,
  }
}
