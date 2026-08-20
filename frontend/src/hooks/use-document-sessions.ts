import { useCallback, useRef, useState } from "react"

import { SaveDocument } from "../../wailsjs/go/main/App"
import {
  useDocumentRecovery,
  type PersistedDocument,
} from "@/hooks/use-document-recovery"
import { pathName, remapPath } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"

export type { Conflict, PersistedDocument } from "@/hooks/use-document-recovery"

interface DiscardBaseline extends PersistedDocument { localWrites: number }
interface SaveSuspension { paths: Set<string>; pendingPaths: Set<string> }
interface PathRemap { oldPath: string; newPath: string; isDir: boolean }
type PathSaveState = "Save failed" | "Saving…" | "Edited" | "Saved"

function remapMap<T>(source: Map<string, T>, oldPath: string, newPath: string, isDir: boolean) {
  const remapped = new Map<string, T>()
  for (const [path, value] of source) remapped.set(remapPath(path, oldPath, newPath, isDir), value)
  source.clear()
  for (const [path, value] of remapped) source.set(path, value)
}

export function useDocumentSessions() {
  const [documents, setDocumentState] = useState<DocumentSession[]>([])
  const [saveState, setSaveState] = useState<PathSaveState>("Saved")
  const [saveErrors, setSaveErrors] = useState<string[]>([])
  const [saveFailures, setSaveFailures] = useState<Record<string, string>>({})
  const documentsRef = useRef<DocumentSession[]>([])
  const savingPaths = useRef(new Set<string>())
  const suspensions = useRef(new Set<SaveSuspension>())
  const pathEpochs = useRef(new Map<string, number>())
  const persisted = useRef(new Map<string, PersistedDocument>())
  const localWrites = useRef(new Map<string, number>())
  const failures = useRef(new Map<string, string>())
  const saves = useRef(new Map<string, Promise<boolean>>())
  const pathRemaps = useRef<PathRemap[]>([])

  const isSuspended = useCallback((path: string) => {
    for (const suspension of suspensions.current) if (suspension.paths.has(path)) return true
    return false
  }, [])
  const replaceDocuments = useCallback((change: (current: DocumentSession[]) => DocumentSession[]) => {
    const next = change(documentsRef.current)
    for (const document of next) if (!document.dirty) persisted.current.set(document.path, document)
    documentsRef.current = next
    setDocumentState(next)
    return next
  }, [])
  const refreshSaveState = useCallback(() => {
    if (failures.current.size) setSaveState("Save failed")
    else if (savingPaths.current.size) setSaveState("Saving…")
    else if (documentsRef.current.some((document) => document.dirty)) setSaveState("Edited")
    else setSaveState("Saved")
    setSaveErrors([...failures.current.values()])
    setSaveFailures(Object.fromEntries(failures.current))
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
    documentsRef, persisted, localWrites, failures,
    replaceDocuments, enqueueSave, suspendAndWaitForSaves, refreshSaveState,
  })

  const setDocuments = useCallback((next: DocumentSession[]) => {
    invalidatePaths(documentsRef.current.map((document) => document.path))
    pathRemaps.current = []
    documentsRef.current = next
    for (const document of next) if (!document.dirty) persisted.current.set(document.path, document)
    setDocumentState(next)
    recovery.retainRecoveryPaths(new Set(next.map((document) => document.path)))
    refreshSaveState()
  }, [invalidatePaths, recovery.retainRecoveryPaths, refreshSaveState])
  const removeDocuments = useCallback((matches: (document: DocumentSession) => boolean) => {
    const removed = documentsRef.current.filter(matches)
    if (!removed.length) return documentsRef.current
    invalidatePaths(removed.map((document) => document.path))
    const next = documentsRef.current.filter((document) => !matches(document))
    documentsRef.current = next
    setDocumentState(next)
    recovery.retainRecoveryPaths(new Set(next.map((document) => document.path)))
    refreshSaveState()
    return next
  }, [invalidatePaths, recovery.retainRecoveryPaths, refreshSaveState])
  const updateDocument = useCallback((path: string, content: string) => {
    replaceDocuments((current) => current.map((document) => (
      document.path === path ? { ...document, content, dirty: true } : document
    )))
    refreshSaveState()
  }, [refreshSaveState, replaceDocuments])
  const saveOnce = useCallback((path: string): Promise<boolean> => {
    const existing = saves.current.get(path)
    if (existing) return existing
    const pending = documentsRef.current.find((document) => document.path === path)
    if (!pending?.dirty || isSuspended(path)) return Promise.resolve(!pending?.dirty)
    return enqueueSave(path, async (isCurrent) => {
      try {
        const saved = await SaveDocument(path, pending.content, pending.version)
        if (!isCurrent()) return false
        persisted.current.set(path, { path, content: pending.content, version: saved.version })
        localWrites.current.set(path, (localWrites.current.get(path) ?? 0) + 1)
        replaceDocuments((current) => current.map((document) => document.path === path
          ? { ...document, version: saved.version, dirty: document.content !== pending.content, readOnly: false }
          : document))
        failures.current.delete(path)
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
    remapMap(localWrites.current, oldPath, newPath, isDir)
    remapMap(failures.current, oldPath, newPath, isDir)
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
  const capturePersisted = useCallback((paths: string[]) => paths.map((path) => {
    const document = persisted.current.get(path)
    return document ? { ...document, localWrites: localWrites.current.get(path) ?? 0 } : undefined
  }), [])
  const suspendAndRollbackSaves = useCallback(async (baseline: (DiscardBaseline | undefined)[]) => {
    const currentBaseline = baseline.map((document) => document && ({
      ...document,
      path: pathRemaps.current.reduce(
        (path, change) => remapPath(path, change.oldPath, change.newPath, change.isDir),
        document.path,
      ),
    }))
    const paths = currentBaseline.flatMap((document) => document ? [document.path] : [])
    if (paths.length !== baseline.length) throw new Error("cannot discard a document without a saved baseline")
    const resume = await suspendAndWaitForSaves(paths)
    let rollbackPath = paths[0] ?? "discard"
    try {
      for (const original of currentBaseline as DiscardBaseline[]) {
        rollbackPath = original.path
        const current = persisted.current.get(original.path)
        if (!current || (localWrites.current.get(original.path) ?? 0) === original.localWrites) continue
        if (current.content === original.content) continue
        const restored = await SaveDocument(original.path, original.content, current.version)
        persisted.current.set(original.path, { ...original, version: restored.version })
        localWrites.current.set(original.path, (localWrites.current.get(original.path) ?? 0) + 1)
        replaceDocuments((documents) => documents.map((document) => document.path === original.path
          ? { ...document, version: restored.version, dirty: document.content !== original.content }
          : document))
      }
      invalidatePaths(paths)
      return resume
    } catch (cause) {
      failures.current.set(rollbackPath, String(cause))
      refreshSaveState()
      resume()
      throw cause
    }
  }, [invalidatePaths, refreshSaveState, replaceDocuments, suspendAndWaitForSaves])
  const saveStateForPath = useCallback((path: string): PathSaveState => {
    if (failures.current.has(path)) return "Save failed"
    if (savingPaths.current.has(path)) return "Saving…"
    if (documentsRef.current.some((document) => document.path === path && document.dirty)) return "Edited"
    return "Saved"
  }, [])
  const dismissSaveErrors = useCallback(() => { failures.current.clear(); refreshSaveState() }, [refreshSaveState])

  return {
    documents, documentsRef, setDocuments, removeDocuments, replaceDocuments, updateDocument,
    saveDocument, saveDocuments, saveMatching, settleMatching, saveOnce, suspendAndWaitForSaves,
    remapSessionPaths, capturePersisted, suspendAndRollbackSaves, saveState, saveStateForPath,
    saveErrors, saveFailures, dismissSaveErrors, conflict: recovery.conflict,
    resolveConflict: recovery.resolveConflict, missingPath: recovery.missingPath,
    restoreDocument: recovery.restoreDocument, saveIssueBusy: recovery.saveIssueBusy,
  }
}
