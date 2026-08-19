import { useCallback, useRef, useState } from "react"
import { ReadDocument, SaveDocument } from "../../wailsjs/go/main/App"
import type { DocumentSession } from "@/types"

export interface Conflict { path: string; diskContent: string; diskVersion: string }
export interface PersistedDocument { path: string; content: string; version: string }
interface DiscardBaseline extends PersistedDocument { localWrites: number }

// These phrases are the only thing connecting a Go refusal to the prompt it
// should raise here. internal/workspace/error_contract_test.go pins them from
// the other side; change a phrase in one place and the other test fails.
const isConflict = (cause: unknown) => String(cause).includes("changed on disk")
const isMissing = (cause: unknown) => String(cause).includes("no longer on disk")
const isReadOnly = (cause: unknown) => String(cause).includes("is read-only")

export function useDocumentSessions() {
  const [documents, setDocumentState] = useState<DocumentSession[]>([])
  const [saveState, setSaveState] = useState("Saved")
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [missingPath, setMissingPath] = useState<string | null>(null)
  const [saveErrors, setSaveErrors] = useState<string[]>([])
  const [saveFailures, setSaveFailures] = useState<Record<string, string>>({})
  const [saveIssueBusy, setSaveIssueBusy] = useState(false)
  const documentsRef = useRef<DocumentSession[]>([])
  const savingPaths = useRef(new Set<string>())
  const suspendedPaths = useRef(new Set<string>())
  const pathEpochs = useRef(new Map<string, number>())
  const persisted = useRef(new Map<string, PersistedDocument>())
  const localWrites = useRef(new Map<string, number>())
  const failures = useRef(new Map<string, string>())
  const saves = useRef(new Map<string, Promise<boolean>>())
  const resolvingIssue = useRef(false)

  const replaceDocuments = useCallback((change: (current: DocumentSession[]) => DocumentSession[]) => {
    const next = change(documentsRef.current)
    for (const document of next) {
      if (!document.dirty) persisted.current.set(document.path, document)
    }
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

  const invalidatePaths = useCallback((paths: string[]) => {
    for (const path of paths) pathEpochs.current.set(path, (pathEpochs.current.get(path) ?? 0) + 1)
  }, [])

  const setDocuments = useCallback((next: DocumentSession[]) => {
    invalidatePaths(documentsRef.current.map((document) => document.path))
    documentsRef.current = next
    for (const document of next) {
      if (!document.dirty) persisted.current.set(document.path, document)
    }
    setDocumentState(next)
    setConflict((current) => current && !next.some((document) => document.path === current.path) ? null : current)
    setMissingPath((current) => current && !next.some((document) => document.path === current) ? null : current)
    for (const path of [...failures.current.keys()]) {
      if (!next.some((document) => document.path === path)) failures.current.delete(path)
    }
    refreshSaveState()
  }, [invalidatePaths, refreshSaveState])

  const updateDocument = useCallback((path: string, content: string) => {
    replaceDocuments((current) => current.map((document) => (
      document.path === path ? { ...document, content, dirty: true } : document
    )))
    refreshSaveState()
  }, [refreshSaveState, replaceDocuments])

  const enqueueSave = useCallback((path: string, task: (isCurrent: () => boolean) => Promise<boolean>) => {
    const previous = saves.current.get(path)
    const epoch = pathEpochs.current.get(path) ?? 0
    savingPaths.current.add(path)
    refreshSaveState()
    let request!: Promise<boolean>
    request = (async () => {
      if (previous) await previous
      const isCurrent = () => (pathEpochs.current.get(path) ?? 0) === epoch
      if (suspendedPaths.current.has(path) || !isCurrent()) return false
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
  }, [refreshSaveState])

  const recordSaveFailure = useCallback(async (path: string, cause: unknown, isCurrent: () => boolean) => {
    if (!isCurrent()) return
    failures.current.set(path, String(cause))
    // The standing note is captured when the document opens, so a later change
    // to the file's own mode has to correct it from the save path.
    if (isReadOnly(cause)) {
      replaceDocuments((current) => current.map((document) => document.path === path
        ? { ...document, readOnly: true }
        : document))
    }
    if (isMissing(cause)) setMissingPath(path)
    if (isConflict(cause)) {
      try {
        const disk = await ReadDocument(path)
        if (isCurrent()) {
          persisted.current.set(path, disk)
          setConflict({ path, diskContent: disk.content, diskVersion: disk.version })
        }
      } catch {
        // The original save error remains the useful explanation.
      }
    }
  }, [])

  const saveOnce = useCallback((path: string): Promise<boolean> => {
    const existing = saves.current.get(path)
    if (existing) return existing
    const pending = documentsRef.current.find((document) => document.path === path)
    if (!pending?.dirty || suspendedPaths.current.has(path)) return Promise.resolve(!pending?.dirty)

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
        await recordSaveFailure(path, cause, isCurrent)
        return false
      }
    })
  }, [enqueueSave, recordSaveFailure, replaceDocuments])

  const saveDocument = useCallback(async (path: string) => {
    while (documentsRef.current.some((document) => document.path === path && document.dirty)) {
      if (!(await saveOnce(path))) return false
    }
    return true
  }, [saveOnce])

  const saveDocuments = useCallback(async (paths: string[]) => {
    const results = await Promise.all(paths.map(saveDocument))
    return results.every(Boolean)
  }, [saveDocument])

  const saveMatching = useCallback((matches: (document: DocumentSession) => boolean) => {
    return saveDocuments(documentsRef.current.filter(matches).map((document) => document.path))
  }, [saveDocuments])

  /** The editor flushes a change into React state just after a save has
      reported a clean buffer, so a single pass can miss the newest edit
      entirely. Anything that then reads the file - duplicate, rename, move,
      trash, close - has to settle the buffer first, or it acts on the bytes
      from before the edit. */
  const settleMatching = useCallback(async (matches: (document: DocumentSession) => boolean) => {
    const outstanding = () => documentsRef.current.some((document) => matches(document) && document.dirty)
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!(await saveMatching(matches))) return false
      if (!outstanding()) return true
    }
    return !outstanding()
  }, [saveMatching])

  const suspendAndWaitForSaves = useCallback(async (paths: string[]) => {
    for (const path of paths) suspendedPaths.current.add(path)
    while (true) {
      const pending = paths.map((path) => saves.current.get(path)).filter(Boolean) as Promise<boolean>[]
      if (!pending.length) break
      await Promise.allSettled(pending)
    }
    invalidatePaths(paths)
    return () => { for (const path of paths) suspendedPaths.current.delete(path) }
  }, [invalidatePaths])

  const capturePersisted = useCallback((paths: string[]) => paths.map((path) => {
    const document = persisted.current.get(path)
    return document ? { ...document, localWrites: localWrites.current.get(path) ?? 0 } : undefined
  }), [])

  const suspendAndRollbackSaves = useCallback(async (baseline: (DiscardBaseline | undefined)[]) => {
    const paths = baseline.flatMap((document) => document ? [document.path] : [])
    if (paths.length !== baseline.length) throw new Error("cannot discard a document without a saved baseline")
    const resume = await suspendAndWaitForSaves(paths)
    try {
      for (const original of baseline as DiscardBaseline[]) {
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
      failures.current.set(paths[0] ?? "discard", String(cause))
      refreshSaveState()
      resume()
      throw cause
    }
  }, [invalidatePaths, refreshSaveState, replaceDocuments, suspendAndWaitForSaves])

  const resolveConflict = useCallback(async (choice: "keepMine" | "useDisk") => {
    if (!conflict || resolvingIssue.current) return
    resolvingIssue.current = true
    setSaveIssueBusy(true)
    const { path, diskContent, diskVersion } = conflict
    try {
      if (choice === "useDisk") {
        const resume = await suspendAndWaitForSaves([path])
        replaceDocuments((current) => current.map((document) => document.path === path
          ? { ...document, content: diskContent, version: diskVersion, dirty: false }
          : document))
        failures.current.delete(path)
        persisted.current.set(path, { path, content: diskContent, version: diskVersion })
        setConflict(null)
        resume()
        refreshSaveState()
        return
      }

      const mine = documentsRef.current.find((document) => document.path === path)
      if (!mine) return
      const succeeded = await enqueueSave(path, async (isCurrent) => {
        try {
          const saved = await SaveDocument(path, mine.content, diskVersion)
          if (!isCurrent()) return false
          persisted.current.set(path, { path, content: mine.content, version: saved.version })
          localWrites.current.set(path, (localWrites.current.get(path) ?? 0) + 1)
          replaceDocuments((current) => current.map((document) => document.path === path
            ? { ...document, version: saved.version, dirty: document.content !== mine.content }
            : document))
          failures.current.delete(path)
          return true
        } catch (cause) {
          if (!isCurrent()) return false
          await recordSaveFailure(path, cause, isCurrent)
          return false
        }
      })
      if (succeeded) setConflict(null)
    } finally {
      resolvingIssue.current = false
      setSaveIssueBusy(false)
      refreshSaveState()
    }
  }, [conflict, enqueueSave, recordSaveFailure, refreshSaveState, replaceDocuments, suspendAndWaitForSaves])

  const restoreDocument = useCallback(async () => {
    if (!missingPath || resolvingIssue.current) return
    resolvingIssue.current = true
    setSaveIssueBusy(true)
    const path = missingPath
    try {
      const mine = documentsRef.current.find((document) => document.path === path)
      if (!mine) return
      await enqueueSave(path, async (isCurrent) => {
        try {
          const disk = await ReadDocument(path)
          if (!isCurrent()) return false
          persisted.current.set(path, disk)
          failures.current.delete(path)
          setMissingPath(null)
          setConflict({ path, diskContent: disk.content, diskVersion: disk.version })
          return false
        } catch {
          // Still absent: SaveDocument creates it only if the path remains absent.
        }
        if (!isCurrent()) return false
        try {
          const saved = await SaveDocument(path, mine.content, "")
          if (!isCurrent()) return false
          persisted.current.set(path, { path, content: mine.content, version: saved.version })
          localWrites.current.set(path, (localWrites.current.get(path) ?? 0) + 1)
          replaceDocuments((current) => current.map((document) => document.path === path
            ? { ...document, version: saved.version, dirty: document.content !== mine.content }
            : document))
          failures.current.delete(path)
          setMissingPath(null)
          return true
        } catch (cause) {
          if (!isCurrent()) return false
          await recordSaveFailure(path, cause, isCurrent)
          return false
        }
      })
    } finally {
      resolvingIssue.current = false
      setSaveIssueBusy(false)
      refreshSaveState()
    }
  }, [enqueueSave, missingPath, recordSaveFailure, refreshSaveState, replaceDocuments])

  const dismissSaveErrors = useCallback(() => {
    failures.current.clear()
    refreshSaveState()
  }, [refreshSaveState])

  return {
    documents, documentsRef, setDocuments, replaceDocuments, updateDocument,
    saveDocument, saveDocuments, saveMatching, settleMatching, saveOnce, suspendAndWaitForSaves,
    capturePersisted, suspendAndRollbackSaves,
    saveState, saveErrors, saveFailures, dismissSaveErrors,
    conflict, resolveConflict, missingPath, restoreDocument, saveIssueBusy,
  }
}
