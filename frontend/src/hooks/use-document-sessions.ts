import { useCallback, useRef, useState } from "react"

import { ReadDocument, SaveDocument } from "../../wailsjs/go/main/App"
import type { DocumentSession } from "@/types"

export interface Conflict {
  path: string
  diskContent: string
  diskVersion: string
}

function isConflict(cause: unknown) {
  return String(cause).includes("changed on disk")
}

function isMissing(cause: unknown) {
  return String(cause).includes("no longer on disk")
}

export function useDocumentSessions() {
  const [documents, setDocumentState] = useState<DocumentSession[]>([])
  const [saveState, setSaveState] = useState("Saved")
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [missingPath, setMissingPath] = useState<string | null>(null)
  const [saveErrors, setSaveErrors] = useState<string[]>([])
  const [saveFailures, setSaveFailures] = useState<Record<string, string>>({})
  const documentsRef = useRef<DocumentSession[]>([])
  const savingPaths = useRef(new Set<string>())
  const failures = useRef(new Map<string, string>())
  const saves = useRef(new Map<string, Promise<boolean>>())

  const replaceDocuments = useCallback((change: (current: DocumentSession[]) => DocumentSession[]) => {
    const next = change(documentsRef.current)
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

  const setDocuments = useCallback((next: DocumentSession[]) => {
    documentsRef.current = next
    setDocumentState(next)
    setConflict((current) => current && !next.some((document) => document.path === current.path) ? null : current)
    setMissingPath((current) => current && !next.some((document) => document.path === current) ? null : current)
    for (const path of [...failures.current.keys()]) {
      if (!next.some((document) => document.path === path)) failures.current.delete(path)
    }
    refreshSaveState()
  }, [refreshSaveState])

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
    if (!pending?.dirty) return Promise.resolve(true)

    savingPaths.current.add(path)
    refreshSaveState()
    const request = (async () => {
      try {
        const saved = await SaveDocument(path, pending.content, pending.version)
        replaceDocuments((current) => current.map((document) => {
          if (document.path !== path) return document
          return { ...document, version: saved.version, dirty: document.content !== pending.content }
        }))
        failures.current.delete(path)
        return true
      } catch (cause) {
        failures.current.set(path, String(cause))
        if (isMissing(cause)) setMissingPath(path)
        if (isConflict(cause)) {
          try {
            const disk = await ReadDocument(path)
            setConflict({ path, diskContent: disk.content, diskVersion: disk.version })
          } catch {
            // The original save error remains the useful explanation.
          }
        }
        return false
      } finally {
        saves.current.delete(path)
        savingPaths.current.delete(path)
        refreshSaveState()
      }
    })()
    saves.current.set(path, request)
    return request
  }, [refreshSaveState, replaceDocuments])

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

  const resolveConflict = useCallback(async (choice: "keepMine" | "useDisk") => {
    if (!conflict) return
    const { path, diskContent, diskVersion } = conflict
    setConflict(null)
    if (choice === "useDisk") {
      replaceDocuments((current) => current.map((document) => (
        document.path === path ? { ...document, content: diskContent, version: diskVersion, dirty: false } : document
      )))
      failures.current.delete(path)
      refreshSaveState()
      return
    }

    const mine = documentsRef.current.find((document) => document.path === path)
    if (!mine) return
    savingPaths.current.add(path)
    refreshSaveState()
    try {
      const saved = await SaveDocument(path, mine.content, diskVersion)
      replaceDocuments((current) => current.map((document) => (
        document.path === path
          ? { ...document, version: saved.version, dirty: document.content !== mine.content }
          : document
      )))
      failures.current.delete(path)
    } catch (cause) {
      failures.current.set(path, String(cause))
    } finally {
      savingPaths.current.delete(path)
      refreshSaveState()
    }
  }, [conflict, refreshSaveState, replaceDocuments])

  const restoreDocument = useCallback(async () => {
    if (!missingPath) return
    const mine = documentsRef.current.find((document) => document.path === missingPath)
    if (!mine) return
    savingPaths.current.add(missingPath)
    refreshSaveState()
    try {
      const saved = await SaveDocument(missingPath, mine.content, "")
      replaceDocuments((current) => current.map((document) => (
        document.path === missingPath
          ? { ...document, version: saved.version, dirty: document.content !== mine.content }
          : document
      )))
      failures.current.delete(missingPath)
      setMissingPath(null)
    } catch (cause) {
      failures.current.set(missingPath, String(cause))
    } finally {
      savingPaths.current.delete(missingPath)
      refreshSaveState()
    }
  }, [missingPath, refreshSaveState, replaceDocuments])

  const dismissSaveErrors = useCallback(() => {
    failures.current.clear()
    refreshSaveState()
  }, [refreshSaveState])

  return {
    documents,
    documentsRef,
    setDocuments,
    replaceDocuments,
    updateDocument,
    saveDocument,
    saveDocuments,
    saveMatching,
    saveOnce,
    saveState,
    saveErrors,
    saveFailures,
    dismissSaveErrors,
    conflict,
    resolveConflict,
    missingPath,
    restoreDocument,
  }
}
