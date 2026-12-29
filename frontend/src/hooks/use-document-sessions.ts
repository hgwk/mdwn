import { useCallback, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { SaveDocument } from "../../wailsjs/go/main/App"
import { useDiscardRollback } from "@/hooks/use-discard-rollback"
import { useConflictOnDisk } from "@/hooks/use-conflict-on-disk"
import { useDocumentRecovery } from "@/hooks/use-document-recovery"
import { useFileHeldElsewhere } from "@/hooks/use-file-held-elsewhere"
import { useGoneDocuments } from "@/hooks/use-gone-documents"
import { type Taken, useOutsideBesideEdit } from "@/hooks/use-outside-beside-edit"
import { useUnfinishedFiles } from "@/hooks/use-unfinished-files"
import { useReaderLines } from "@/hooks/use-reader-lines"
import { useSaveQueue } from "@/hooks/use-save-queue"
import { type LocalWrites, noteLocalWrite, type PathRemap, type PersistedDocument } from "@/lib/document-discard-baseline"
import type { DocumentSaveIssue } from "@/lib/document-save-issue"
import { remapDismissedSaveIssues, remapDocumentSaveIssues, visibleDocumentSaveIssues } from "@/lib/document-save-issue-state"
import { pathName, remapPath, remapPathMap } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"
export type { Conflict } from "@/hooks/use-document-recovery"
export type { PersistedDocument } from "@/lib/document-discard-baseline"
type PathSaveState = "Not on disk" | "Save failed" | "Saving…" | "Edited" | "Saved"
const ignoreIdentityChange = () => {}
export function useDocumentSessions(onIdentityChange: (path: string, identity?: string) => void = ignoreIdentityChange) {
  const [documents, setDocumentState] = useState<DocumentSession[]>([])
  const [saveState, setSaveState] = useState<PathSaveState>("Saved")
  const [saveIssues, setSaveIssues] = useState<DocumentSaveIssue[]>([])
  const documentsRef = useRef<DocumentSession[]>([])
  const savingPaths = useRef(new Set<string>())
  const persisted = useRef(new Map<string, PersistedDocument>())
  const localWrites = useRef(new Map<string, LocalWrites>())
  const issues = useRef(new Map<string, DocumentSaveIssue>())
  const dismissedIssues = useRef(new Set<string>())
  const pathRemaps = useRef<PathRemap[]>([])
  const sessionIds = useRef(new Map<string, number>())
  const nextSessionId = useRef(0)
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
  /** The same for text that did not come from the editor, which has it before
      this returns. A key landing in between would send the text from before with
      the new version on it, and its save would write over what had just come. */
  const replaceText = useCallback((change: (current: DocumentSession[]) => DocumentSession[]) => {
    flushSync(() => { replaceDocuments(change) })
  }, [replaceDocuments])
  const refreshSaveState = useCallback(() => {
    const visibleIssues = visibleDocumentSaveIssues(issues.current, dismissedIssues.current)
    if (visibleIssues.length) setSaveState("Save failed")
    else if (savingPaths.current.size) setSaveState("Saving…")
    else if (documentsRef.current.some((document) => document.dirty)) setSaveState("Edited")
    else setSaveState("Saved")
    setSaveIssues(visibleIssues)
  }, [])
  const {
    saves, suspensions, isSuspended, invalidatePaths, enqueueSave, suspendAndWaitForSaves,
  } = useSaveQueue(savingPaths, refreshSaveState)
  /** Stable, because callers hold it: the comparison keys its pair on this and
      watches it in an effect, and a new function every render would run that
      effect on every keystroke. The ids live in a ref, so there is nothing to
      depend on. */
  const sessionIdForPath = useCallback((path: string) => sessionIds.current.get(path), [])
  const { noteReaderSave, reachesReader, noteOutside, forgetReaderLines } = useReaderLines(persisted, sessionIdForPath)
  const { wholeOf, versionHeld, fromDisk, forgetSettled } = useUnfinishedFiles(sessionIdForPath, { reachesReader, noteOutside })
  const recovery = useDocumentRecovery({
    documentsRef, persisted, localWrites, issues, dismissedIssues,
    replaceDocuments, replaceText, enqueueSave, suspendAndWaitForSaves, refreshSaveState,
    sessionIdForPath, onIdentityChange, noteReaderSave, forgetReaderLines,
  })
  useConflictOnDisk({ issues, busyIssuePaths: recovery.busyIssuePaths, publishConflict: recovery.publishConflict })
  const { takeBesideEdit, forgetTakes, askNextTime } = useOutsideBesideEdit({
    documentsRef, persisted, issues, replaceDocuments, replaceText, onIdentityChange, noteReaderSave, reachesReader, noteOutside, wholeOf, versionHeld,
  })
  const { waitsForProgram, heldBack, isHeldBack, saveLanded, useSavingOnceReleased } = useFileHeldElsewhere({ documents, documentsRef, issues, forgetTakes })
  const setDocuments = useCallback((next: DocumentSession[]) => {
    for (const { path } of documentsRef.current) forgetReaderLines(path)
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
  }, [forgetReaderLines, invalidatePaths, recovery.resetRecoveryState, refreshSaveState])
  const removeDocuments = useCallback((matches: (document: DocumentSession) => boolean) => {
    const removed = documentsRef.current.filter(matches)
    if (!removed.length) return documentsRef.current
    invalidatePaths(removed.map((document) => document.path))
    const next = documentsRef.current.filter((document) => !matches(document))
    for (const document of removed) {
      forgetReaderLines(document.path)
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
  }, [forgetReaderLines, invalidatePaths, recovery.retainRecoveryPaths, refreshSaveState])
  const updateDocument = useCallback((drawnAt: string, content: string) => {
    // The editor names the path it was last drawn with. A file that has moved
    // since, before the window was drawn again, takes the key along.
    const path = documentsRef.current.some((document) => document.path === drawnAt) ? drawnAt
      : pathRemaps.current.reduce((at, { oldPath, newPath, isDir }) => remapPath(at, oldPath, newPath, isDir), drawnAt)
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
        noteReaderSave(path)
        persisted.current.set(path, { path, content: pending.content, version: saved.version, identity: saved.identity })
        noteLocalWrite(localWrites.current, path, saved.version)
        replaceDocuments((current) => current.map((document) => document.path === path
          ? { ...document, version: saved.version, identity: saved.identity,
              dirty: document.content !== pending.content, readOnly: false }
          : document))
        issues.current.delete(path)
        dismissedIssues.current.delete(path)
        saveLanded(path)
        return true
      } catch (cause) {
        if (!isCurrent() || waitsForProgram(path, cause)) return false
        const { outcome, disk } = await takeBesideEdit(pending, cause, isCurrent).catch((): Taken => ({ outcome: "ask" }))
        if (outcome !== "ask" || !isCurrent()) return outcome === "taken" || outcome === "saved"
        await recovery.recordSaveFailure(path, cause, isCurrent, disk)
        return false
      }
    })
  }, [enqueueSave, isSuspended, noteReaderSave, recovery.recordSaveFailure, replaceDocuments, saveLanded, takeBesideEdit, waitsForProgram])
  useSavingOnceReleased(saveOnce)
  const saveDocument = useCallback(async (path: string) => {
    while (documentsRef.current.find((document) => document.path === path)?.dirty) {
      if (await saveOnce(path)) continue
      const cause = heldBack(path)
      if (cause) await recovery.recordSaveFailure(path, cause, () => true)
      return false
    }
    return true
  }, [heldBack, recovery.recordSaveFailure, saveOnce])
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
  const gone = useGoneDocuments({
    documentsRef, issues, dismissedIssues, replaceDocuments, suspendAndWaitForSaves, remapSessionPaths, refreshSaveState,
    onReturn: askNextTime,
  })
  const { capturePersisted, suspendAndRollbackSaves } = useDiscardRollback({
    documentsRef, persisted, localWrites, sessionIds, pathRemaps, replaceDocuments,
    invalidatePaths, suspendAndWaitForSaves, recordSaveFailure: recovery.recordSaveFailure,
  })
  const saveStateForPath = useCallback((path: string): PathSaveState => {
    if (gone.isGone(path)) return "Not on disk"
    if (issues.current.has(path) && !dismissedIssues.current.has(path)) return "Save failed"
    if (savingPaths.current.has(path)) return "Saving…"
    if (documentsRef.current.some((document) => document.path === path && document.dirty)) return "Edited"
    return "Saved"
  }, [gone.isGone])
  const dismissSaveIssue = useCallback((path: string) => {
    if (issues.current.has(path)) dismissedIssues.current.add(path)
    refreshSaveState()
  }, [refreshSaveState])
  const saveFailures = Object.fromEntries(saveIssues.map((issue) => [issue.path, issue.message]))
  const hasSaveIssue = useCallback((path: string) => issues.current.has(path), [])
  const saveProblemForPath = useCallback((path: string) => issues.current.get(path)?.kind, [])

  return {
    documents, documentsRef, setDocuments, removeDocuments, replaceDocuments, replaceText, updateDocument,
    /** Which open document this is, as opposed to which path it currently has.
        The editor is keyed on it, so it must survive a rename - remapSessionPaths
        moves it - and must never be handed to a different document. */
    sessionIdForPath,
    saveDocument, saveDocuments, saveMatching, settleMatching, saveOnce, suspendAndWaitForSaves,
    remapSessionPaths, capturePersisted, suspendAndRollbackSaves, saveState, saveStateForPath,
    saveFailures, saveIssues, dismissSaveIssue, hasSaveIssue, isHeldBack, saveProblemForPath, fromDisk, forgetSettled, ...gone,
    conflict: recovery.conflict, missingPath: recovery.missingPath, resolveConflict: recovery.resolveConflict,
    keepBoth: recovery.keepBoth, editBase: recovery.editBase, rememberEditBase: recovery.rememberEditBase,
    restoreDocument: recovery.restoreDocument,
    retryDocument: recovery.retryDocument, busyIssuePaths: recovery.busyIssuePaths,
  }
}
