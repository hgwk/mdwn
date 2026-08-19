import { useCallback, useEffect, useState } from "react"

import { ChooseFinderIcon, CreateDocument, CreateFolder, DuplicateDocument, MoveEntry, OpenFile, OpenWorkspace, ReadDocument, RenameEntry, ReopenWorkspace, ResetFinderIcon, SaveDocument, SetFinderLabel, TrashEntry } from "../../wailsjs/go/main/App"
import { isSameOrDescendant, pathName, remapPath } from "@/lib/remap-path"
import type { DocumentSession, RenameResult, WorkspaceSnapshot } from "@/types"

const recentWorkspaceKey = "mdwn.recent-workspace"

export interface Conflict {
  path: string
  diskContent: string
  diskVersion: string
}

function isConflict(cause: unknown) {
  return String(cause).includes("changed on disk")
}

export function useWorkspace() {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null)
  const [documents, setDocuments] = useState<DocumentSession[]>([])
  const [activePath, setActivePath] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState("Saved")
  const [conflict, setConflict] = useState<Conflict | null>(null)

  const useSnapshot = useCallback((next: WorkspaceSnapshot) => {
    setSnapshot(next)
    setDocuments([])
    setActivePath(null)
    setError(null)
    localStorage.setItem(recentWorkspaceKey, next.path)
  }, [])

  const openWorkspace = useCallback(async () => {
    setBusy(true)
    try {
      useSnapshot(await OpenWorkspace())
    } catch (cause) {
      const message = String(cause)
      if (!message.toLowerCase().includes("cancel")) setError(message)
    } finally {
      setBusy(false)
    }
  }, [useSnapshot])

  useEffect(() => {
    const recent = localStorage.getItem(recentWorkspaceKey)
    if (!recent) return
    ReopenWorkspace(recent).then(useSnapshot).catch(() => localStorage.removeItem(recentWorkspaceKey))
  }, [useSnapshot])

  const openDocument = useCallback(async (path: string) => {
    setActivePath(path)
    if (documents.some((document) => document.path === path)) return
    try {
      const document = await ReadDocument(path)
      setDocuments((current) => current.some((item) => item.path === path) ? current : [...current, { ...document, dirty: false }])
      setError(null)
    } catch (cause) {
      setError(String(cause))
      setActivePath((current) => current === path ? null : current)
    }
  }, [documents])

  const openFile = useCallback(async (path: string) => {
    try {
      const opened = await OpenFile(path)
      setSnapshot(opened.workspace)
      setDocuments([{ ...opened.document, dirty: false }])
      setActivePath(opened.document.path)
      setError(null)
      localStorage.setItem(recentWorkspaceKey, opened.workspace.path)
    } catch (cause) {
      setError(String(cause))
    }
  }, [])

  const updateDocument = useCallback((path: string, content: string) => {
    setDocuments((current) => current.map((document) => document.path === path ? { ...document, content, dirty: true } : document))
    setSaveState("Edited")
  }, [])

  const saveDocument = useCallback(async (path: string) => {
    const pending = documents.find((document) => document.path === path)
    if (!pending?.dirty) return true
    setSaveState("Saving…")
    try {
      const saved = await SaveDocument(path, pending.content, pending.version)
      setDocuments((current) => current.map((document) => {
        if (document.path !== path) return document
        const unchanged = document.content === pending.content
        return { ...document, version: saved.version, dirty: !unchanged }
      }))
      setSaveState("Saved")
      setError(null)
      return true
    } catch (cause) {
      setSaveState("Save failed")
      setError(String(cause))
      // A version clash is recoverable, but only if the reader can see what
      // the other writer put there.
      if (isConflict(cause)) {
        try {
          const disk = await ReadDocument(path)
          setConflict({ path, diskContent: disk.content, diskVersion: disk.version })
        } catch {
          // The file went away entirely; the plain error already says so.
        }
      }
      return false
    }
  }, [documents])

  useEffect(() => {
    if (!documents.some((document) => document.dirty)) return
    const timer = window.setTimeout(() => {
      for (const document of documents) {
        if (document.dirty) void saveDocument(document.path)
      }
    }, 800)
    return () => window.clearTimeout(timer)
  }, [documents, saveDocument])

  const dismissError = useCallback(() => setError(null), [])

  const resolveConflict = useCallback(async (choice: "keepMine" | "useDisk") => {
    if (!conflict) return
    const { path, diskContent, diskVersion } = conflict
    setConflict(null)
    if (choice === "useDisk") {
      setDocuments((current) => current.map((document) => (
        document.path === path ? { ...document, content: diskContent, version: diskVersion, dirty: false } : document
      )))
      setSaveState("Saved")
      setError(null)
      return
    }
    // Keep mine: save against the version now on disk so the write is still
    // guarded, it just no longer loses to the other writer.
    const mine = documents.find((document) => document.path === path)
    if (!mine) return
    setSaveState("Saving…")
    try {
      const saved = await SaveDocument(path, mine.content, diskVersion)
      setDocuments((current) => current.map((document) => (
        document.path === path ? { ...document, version: saved.version, dirty: false } : document
      )))
      setSaveState("Saved")
      setError(null)
    } catch (cause) {
      setSaveState("Save failed")
      setError(String(cause))
    }
  }, [conflict, documents])

  const closeDocument = useCallback(async (path: string) => {
    const closingIndex = documents.findIndex((document) => document.path === path)
    const closing = documents[closingIndex]
    if (!closing) return
    if (closing.dirty && !(await saveDocument(path))) return
    const remaining = documents.filter((document) => document.path !== path)
    setDocuments(remaining)
    if (activePath === path) {
      setActivePath(remaining[Math.min(closingIndex, remaining.length - 1)]?.path ?? null)
    }
  }, [activePath, documents, saveDocument])

  const createDocument = useCallback(async (parent: string, name: string) => {
    try {
      const document = await CreateDocument(parent, name)
      if (snapshot) setSnapshot(await ReopenWorkspace(snapshot.path))
      setDocuments((current) => [...current, { ...document, dirty: false }])
      setActivePath(document.path)
      setError(null)
    } catch (cause) {
      setError(String(cause))
      throw cause
    }
  }, [snapshot])

  const duplicateDocument = useCallback(async (path: string) => {
    try {
      const document = await DuplicateDocument(path)
      if (snapshot) setSnapshot(await ReopenWorkspace(snapshot.path))
      setDocuments((current) => [...current, { ...document, dirty: false }])
      setActivePath(document.path)
      setError(null)
    } catch (cause) {
      setError(String(cause))
    }
  }, [snapshot])

  const renameEntry = useCallback(async (path: string, name: string) => {
    try {
      const result = await RenameEntry(path, name)
      setSnapshot(result.workspace)
      setDocuments((current) => current.map((document) => {
        const nextPath = remapPath(document.path, result.oldPath, result.newPath, result.isDir)
        return nextPath === document.path ? document : { ...document, path: nextPath, name: pathName(nextPath) }
      }))
      setActivePath((current) => current ? remapPath(current, result.oldPath, result.newPath, result.isDir) : null)
      setError(null)
      return result
    } catch (cause) {
      setError(String(cause))
      throw cause
    }
  }, [])

  const createFolder = useCallback(async (parent: string, name: string) => {
    try {
      setSnapshot(await CreateFolder(parent, name))
      setError(null)
    } catch (cause) {
      setError(String(cause))
      throw cause
    }
  }, [])

  const applyPathChange = useCallback((result: RenameResult) => {
    setSnapshot(result.workspace)
    setDocuments((current) => current.map((document) => {
      const nextPath = remapPath(document.path, result.oldPath, result.newPath, result.isDir)
      return nextPath === document.path ? document : { ...document, path: nextPath, name: pathName(nextPath) }
    }))
    setActivePath((current) => current ? remapPath(current, result.oldPath, result.newPath, result.isDir) : null)
  }, [])

  const moveEntry = useCallback(async (path: string, targetFolder: string) => {
    try {
      const result = await MoveEntry(path, targetFolder)
      applyPathChange(result)
      setError(null)
      return result
    } catch (cause) {
      setError(String(cause))
      throw cause
    }
  }, [applyPathChange])

  const trashEntry = useCallback(async (path: string) => {
    try {
      const result = await TrashEntry(path)
      setSnapshot(result.workspace)
      setDocuments((current) => current.filter((document) => !isSameOrDescendant(document.path, result.path)))
      setActivePath((current) => current && isSameOrDescendant(current, result.path) ? null : current)
      setError(null)
      return result
    } catch (cause) {
      setError(String(cause))
      throw cause
    }
  }, [])

  const setFinderLabel = useCallback(async (path: string, label: number) => {
    try {
      setSnapshot(await SetFinderLabel(path, label))
      setError(null)
    } catch (cause) {
      setError(String(cause))
    }
  }, [])

  const chooseFinderIcon = useCallback(async (path: string) => {
    try {
      setSnapshot(await ChooseFinderIcon(path))
      setError(null)
    } catch (cause) {
      const message = String(cause)
      if (!message.toLowerCase().includes("cancel")) setError(message)
    }
  }, [])

  const resetFinderIcon = useCallback(async (path: string) => {
    try {
      setSnapshot(await ResetFinderIcon(path))
      setError(null)
    } catch (cause) {
      setError(String(cause))
    }
  }, [])

  return {
    conflict,
    resolveConflict,
    dismissError,
    snapshot,
    documents,
    activePath,
    busy,
    error,
    saveState,
    openWorkspace,
    openDocument,
    openFile,
    activateDocument: setActivePath,
    updateDocument,
    saveDocument,
    closeDocument,
    createDocument,
    duplicateDocument,
    renameEntry,
    createFolder,
    moveEntry,
    trashEntry,
    setFinderLabel,
    chooseFinderIcon,
    resetFinderIcon,
  }
}
