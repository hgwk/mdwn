import { useCallback, useRef, useState, type MutableRefObject } from "react"

import { ReadDocument, SaveDocument } from "../../wailsjs/go/main/App"
import { remapPath } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"

export interface Conflict { path: string; diskContent: string; diskVersion: string }
export interface PersistedDocument { path: string; content: string; version: string }

type CurrentCheck = () => boolean
type ReplaceDocuments = (change: (current: DocumentSession[]) => DocumentSession[]) => DocumentSession[]
type EnqueueSave = (path: string, task: (isCurrent: CurrentCheck) => Promise<boolean>) => Promise<boolean>
type SuspendSaves = (paths: string[]) => Promise<() => void>

interface RecoveryOptions {
  documentsRef: MutableRefObject<DocumentSession[]>
  persisted: MutableRefObject<Map<string, PersistedDocument>>
  localWrites: MutableRefObject<Map<string, number>>
  failures: MutableRefObject<Map<string, string>>
  replaceDocuments: ReplaceDocuments
  enqueueSave: EnqueueSave
  suspendAndWaitForSaves: SuspendSaves
  refreshSaveState: () => void
}

const isConflict = (cause: unknown) => String(cause).includes("changed on disk")
const isMissing = (cause: unknown) => String(cause).includes("no longer on disk")
const isReadOnly = (cause: unknown) => String(cause).includes("is read-only")

export function useDocumentRecovery(options: RecoveryOptions) {
  const {
    documentsRef, persisted, localWrites, failures,
    replaceDocuments, enqueueSave, suspendAndWaitForSaves, refreshSaveState,
  } = options
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [missingPath, setMissingPath] = useState<string | null>(null)
  const [saveIssueBusy, setSaveIssueBusy] = useState(false)
  const resolvingIssue = useRef(false)

  const recordSaveFailure = useCallback(async (path: string, cause: unknown, isCurrent: CurrentCheck) => {
    if (!isCurrent()) return
    failures.current.set(path, String(cause))
    if (isReadOnly(cause)) replaceDocuments((current) => current.map((document) => document.path === path
      ? { ...document, readOnly: true }
      : document))
    if (isMissing(cause)) {
      setConflict(null)
      setMissingPath(path)
    }
    if (isConflict(cause)) {
      try {
        const disk = await ReadDocument(path)
        if (isCurrent()) {
          persisted.current.set(path, disk)
          setMissingPath(null)
          setConflict({ path, diskContent: disk.content, diskVersion: disk.version })
        }
      } catch { /* Keep the original save error. */ }
    }
  }, [failures, persisted, replaceDocuments])

  const resolveConflict = useCallback(async (choice: "keepMine" | "useDisk") => {
    if (!conflict || resolvingIssue.current) return
    resolvingIssue.current = true
    setSaveIssueBusy(true)
    const { path, diskVersion } = conflict
    try {
      if (choice === "useDisk") {
        const resume = await suspendAndWaitForSaves([path])
        try {
          const disk = await ReadDocument(path)
          if (!documentsRef.current.some((document) => document.path === path)) return
          persisted.current.set(path, disk)
          replaceDocuments((current) => current.map((document) => document.path === path
            ? { ...document, ...disk, dirty: false }
            : document))
          failures.current.delete(path)
          setMissingPath(null)
          setConflict(null)
        } catch (cause) {
          await recordSaveFailure(path, cause, () => documentsRef.current.some((document) => document.path === path))
        } finally {
          resume()
        }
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
  }, [conflict, documentsRef, enqueueSave, failures, localWrites, persisted, recordSaveFailure, refreshSaveState, replaceDocuments, suspendAndWaitForSaves])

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
        } catch { /* SaveDocument compares-and-creates while the path remains absent. */ }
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
  }, [documentsRef, enqueueSave, failures, localWrites, missingPath, persisted, recordSaveFailure, refreshSaveState, replaceDocuments])

  const remapRecoveryPaths = useCallback((oldPath: string, newPath: string, isDir: boolean) => {
    setConflict((current) => current ? { ...current, path: remapPath(current.path, oldPath, newPath, isDir) } : null)
    setMissingPath((current) => current ? remapPath(current, oldPath, newPath, isDir) : null)
  }, [])

  const retainRecoveryPaths = useCallback((retained: Set<string>) => {
    setConflict((current) => current && !retained.has(current.path) ? null : current)
    setMissingPath((current) => current && !retained.has(current) ? null : current)
    for (const path of failures.current.keys()) if (!retained.has(path)) failures.current.delete(path)
  }, [failures])

  return {
    conflict, missingPath, saveIssueBusy, recordSaveFailure, resolveConflict, restoreDocument,
    remapRecoveryPaths, retainRecoveryPaths,
  }
}
