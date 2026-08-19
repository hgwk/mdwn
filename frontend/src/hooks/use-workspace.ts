import { useCallback, useEffect, useRef, useState } from "react"
import { ChooseFinderIcon, CreateDocument, CreateFolder, DuplicateDocument, MoveEntry, OpenFile, OpenWorkspace, QuitApplication, ReadDocument, RenameEntry, ReopenWorkspace, ResetFinderIcon, SetFinderLabel, TrashEntry } from "../../wailsjs/go/main/App"
import { useDocumentSessions } from "@/hooks/use-document-sessions"
import { isSameOrDescendant, pathName, remapPath } from "@/lib/remap-path"
import type { DocumentSession, RenameResult, WorkspaceSnapshot } from "@/types"
export type { Conflict } from "@/hooks/use-document-sessions"
const recentWorkspaceKey = "mdwn.recent-workspace"
export interface UnsavedAction {
  title: string
  description: string
  documentNames: string[]
}
type UnsavedChoice = "save" | "discard" | "cancel"
type GuardedAction = {
  affected: (document: DocumentSession) => boolean
  run: () => Promise<unknown>
  resolve: (value: unknown) => void
  reject: (cause: unknown) => void
}
class ActionCancelled extends Error {}
export function useWorkspace() {
  const sessions = useDocumentSessions()
  const [snapshot, setSnapshotState] = useState<WorkspaceSnapshot | null>(null)
  const [activePath, setActivePath] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [operationError, setOperationError] = useState<string | null>(null)
  const [unsavedAction, setUnsavedAction] = useState<UnsavedAction | null>(null)
  const snapshotRef = useRef<WorkspaceSnapshot | null>(null)
  const guardedAction = useRef<GuardedAction | null>(null)
  const setSnapshot = useCallback((next: WorkspaceSnapshot | null) => {
    snapshotRef.current = next
    setSnapshotState(next)
  }, [])
  const applySnapshot = useCallback((next: WorkspaceSnapshot) => {
    setSnapshot(next)
    sessions.setDocuments([])
    setActivePath(null)
    setOperationError(null)
    localStorage.setItem(recentWorkspaceKey, next.path)
  }, [sessions.setDocuments, setSnapshot])
  const runGuarded = useCallback(<T,>(
    action: Omit<UnsavedAction, "documentNames">,
    affected: (document: DocumentSession) => boolean,
    run: () => Promise<T>,
  ): Promise<T> => {
    const dirty = sessions.documentsRef.current.filter((document) => document.dirty && affected(document))
    if (!dirty.length) return run()
    if (guardedAction.current) return Promise.reject(new ActionCancelled("another action is awaiting confirmation"))
    setUnsavedAction({ ...action, documentNames: dirty.map((document) => document.name) })
    return new Promise<T>((resolve, reject) => {
      guardedAction.current = { affected, run, resolve: (value) => resolve(value as T), reject }
    })
  }, [sessions.documentsRef])
  const resolveUnsavedAction = useCallback(async (choice: UnsavedChoice) => {
    const pending = guardedAction.current
    if (!pending) return
    if (choice === "cancel") {
      guardedAction.current = null
      setUnsavedAction(null)
      pending.reject(new ActionCancelled("action cancelled"))
      return
    }
    if (choice === "save") {
      const paths = sessions.documentsRef.current
        .filter((document) => document.dirty && pending.affected(document))
        .map((document) => document.path)
      if (!(await sessions.saveDocuments(paths))) {
        guardedAction.current = null
        setUnsavedAction(null)
        pending.reject(new Error("one or more documents could not be saved"))
        return
      }
    }
    guardedAction.current = null
    setUnsavedAction(null)
    try {
      pending.resolve(await pending.run())
    } catch (cause) {
      pending.reject(cause)
    }
  }, [sessions.documentsRef, sessions.saveDocuments])
  const openWorkspace = useCallback(async () => {
    setBusy(true)
    try {
      const next = await OpenWorkspace()
      await runGuarded(
        { title: "Save changes before switching folders?", description: "Unsaved changes will otherwise be discarded." },
        () => true,
        async () => {
          await ReopenWorkspace(next.path)
          applySnapshot(next)
        },
      )
    } catch (cause) {
      const message = String(cause)
      if (!(cause instanceof ActionCancelled) && !message.toLowerCase().includes("cancel")) setOperationError(message)
    } finally {
      setBusy(false)
    }
  }, [applySnapshot, runGuarded])
  useEffect(() => {
    const recent = localStorage.getItem(recentWorkspaceKey)
    if (!recent) return
    let cancelled = false
    ReopenWorkspace(recent).then((next) => {
      if (!cancelled && !snapshotRef.current && !sessions.documentsRef.current.length) applySnapshot(next)
    }).catch(() => localStorage.removeItem(recentWorkspaceKey))
    return () => { cancelled = true }
  }, [applySnapshot, sessions.documentsRef])
  const openDocument = useCallback(async (path: string) => {
    setActivePath(path)
    if (sessions.documentsRef.current.some((document) => document.path === path)) return
    try {
      const document = await ReadDocument(path)
      sessions.replaceDocuments((current) => current.some((item) => item.path === path)
        ? current
        : [...current, { ...document, dirty: false }])
      setOperationError(null)
    } catch (cause) {
      setOperationError(String(cause))
      setActivePath((current) => current === path ? null : current)
    }
  }, [sessions.documentsRef, sessions.replaceDocuments])
  const openFile = useCallback(async (path: string) => {
    try {
      const opened = await OpenFile(path)
      if (opened.workspace.path === snapshotRef.current?.path) {
        setSnapshot(opened.workspace)
        sessions.replaceDocuments((current) => current.some((item) => item.path === opened.document.path)
          ? current
          : [...current, { ...opened.document, dirty: false }])
        setActivePath(opened.document.path)
        return
      }
      await runGuarded(
        { title: "Save changes before opening this file?", description: "Opening it will switch to a different folder." },
        () => true,
        async () => {
          await ReopenWorkspace(opened.workspace.path)
          setSnapshot(opened.workspace)
          sessions.setDocuments([{ ...opened.document, dirty: false }])
          setActivePath(opened.document.path)
          localStorage.setItem(recentWorkspaceKey, opened.workspace.path)
        },
      )
      setOperationError(null)
    } catch (cause) {
      if (!(cause instanceof ActionCancelled)) setOperationError(String(cause))
    }
  }, [runGuarded, sessions.replaceDocuments, sessions.setDocuments, setSnapshot])

  useEffect(() => {
    if (!sessions.documents.some((document) => document.dirty)) return
    const timer = window.setTimeout(() => {
      for (const document of sessions.documentsRef.current) {
        if (document.dirty) void sessions.saveOnce(document.path)
      }
    }, 800)
    return () => window.clearTimeout(timer)
  }, [sessions.documents, sessions.documentsRef, sessions.saveOnce])
  const closeDocument = useCallback(async (path: string) => {
    const before = sessions.documentsRef.current
    const closingIndex = before.findIndex((document) => document.path === path)
    if (closingIndex < 0) return
    // The editor can flush a change into state just after a save reported a
    // clean buffer, which used to leave the close button doing nothing at all.
    // Save again for that late arrival instead of silently giving up.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!(await sessions.saveDocument(path))) return
      if (!sessions.documentsRef.current.find((document) => document.path === path)?.dirty) break
    }
    if (sessions.documentsRef.current.find((document) => document.path === path)?.dirty) return
    const remaining = sessions.replaceDocuments((current) => current.filter((document) => document.path !== path))
    if (activePath === path) setActivePath(remaining[Math.min(closingIndex, remaining.length - 1)]?.path ?? null)
  }, [activePath, sessions.documentsRef, sessions.replaceDocuments, sessions.saveDocument])
  const createDocument = useCallback(async (parent: string, name: string) => {
    try {
      const document = await CreateDocument(parent, name)
      if (snapshotRef.current) setSnapshot(await ReopenWorkspace(snapshotRef.current.path))
      sessions.replaceDocuments((current) => [...current, { ...document, dirty: false }])
      setActivePath(document.path)
      setOperationError(null)
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [sessions.replaceDocuments, setSnapshot])
  const duplicateDocument = useCallback(async (path: string) => {
    try {
      if (!(await sessions.saveDocument(path))) return
      const document = await DuplicateDocument(path)
      if (snapshotRef.current) setSnapshot(await ReopenWorkspace(snapshotRef.current.path))
      sessions.replaceDocuments((current) => [...current, { ...document, dirty: false }])
      setActivePath(document.path)
      setOperationError(null)
    } catch (cause) {
      setOperationError(String(cause))
    }
  }, [sessions.replaceDocuments, sessions.saveDocument, setSnapshot])
  const applyPathChange = useCallback((result: RenameResult) => {
    setSnapshot(result.workspace)
    sessions.replaceDocuments((current) => current.map((document) => {
      const nextPath = remapPath(document.path, result.oldPath, result.newPath, result.isDir)
      return nextPath === document.path ? document : { ...document, path: nextPath, name: pathName(nextPath) }
    }))
    setActivePath((current) => current ? remapPath(current, result.oldPath, result.newPath, result.isDir) : null)
  }, [sessions.replaceDocuments, setSnapshot])
  const renameEntry = useCallback(async (path: string, name: string) => {
    try {
      if (!(await sessions.saveMatching((document) => isSameOrDescendant(document.path, path)))) throw new Error("open documents could not be saved before rename")
      const result = await RenameEntry(path, name)
      applyPathChange(result)
      setOperationError(null)
      return result
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [applyPathChange, sessions.saveMatching])

  const createFolder = useCallback(async (parent: string, name: string) => {
    try { setSnapshot(await CreateFolder(parent, name)); setOperationError(null) }
    catch (cause) { setOperationError(String(cause)); throw cause }
  }, [setSnapshot])

  const moveEntry = useCallback(async (path: string, targetFolder: string) => {
    try {
      if (!(await sessions.saveMatching((document) => isSameOrDescendant(document.path, path)))) throw new Error("open documents could not be saved before move")
      const result = await MoveEntry(path, targetFolder)
      applyPathChange(result)
      setOperationError(null)
      return result
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [applyPathChange, sessions.saveMatching])

  const trashEntry = useCallback((path: string) => runGuarded(
    { title: "Save changes before moving to Trash?", description: "Open documents inside this item have unsaved changes." },
    (document) => isSameOrDescendant(document.path, path),
    async () => {
      const result = await TrashEntry(path)
      setSnapshot(result.workspace)
      sessions.setDocuments(sessions.documentsRef.current.filter((document) => !isSameOrDescendant(document.path, result.path)))
      setActivePath((current) => current && isSameOrDescendant(current, result.path) ? null : current)
      setOperationError(null)
      return result
    },
  ).catch((cause) => {
    if (!(cause instanceof ActionCancelled)) setOperationError(String(cause))
    throw cause
  }), [runGuarded, sessions.documentsRef, sessions.setDocuments, setSnapshot])

  const setFinderLabel = useCallback(async (path: string, label: number) => {
    try { setSnapshot(await SetFinderLabel(path, label)); setOperationError(null) }
    catch (cause) { setOperationError(String(cause)) }
  }, [setSnapshot])

  const chooseFinderIcon = useCallback(async (path: string) => {
    try { setSnapshot(await ChooseFinderIcon(path)); setOperationError(null) }
    catch (cause) { if (!String(cause).toLowerCase().includes("cancel")) setOperationError(String(cause)) }
  }, [setSnapshot])

  const resetFinderIcon = useCallback(async (path: string) => {
    try { setSnapshot(await ResetFinderIcon(path)); setOperationError(null) }
    catch (cause) { setOperationError(String(cause)) }
  }, [setSnapshot])

  const quitApplication = useCallback(() => runGuarded(
    { title: "Save changes before quitting?", description: "Unsaved changes will otherwise be discarded." },
    () => true,
    async () => QuitApplication(),
  ).catch((cause) => { if (!(cause instanceof ActionCancelled)) setOperationError(String(cause)) }), [runGuarded])

  const dismissError = useCallback(() => {
    setOperationError(null)
    sessions.dismissSaveErrors()
  }, [sessions.dismissSaveErrors])

  return {
    ...sessions,
    snapshot,
    activePath,
    busy,
    // Prefer the failure that belongs to the document being read, but never
    // hide a failure in another open document - background autosave keeps
    // retrying them, and the messages name their file.
    error: (activePath ? sessions.saveFailures[activePath] : undefined) ?? sessions.saveErrors[0] ?? operationError,
    unsavedAction,
    resolveUnsavedAction,
    dismissError,
    openWorkspace,
    openDocument,
    openFile,
    activateDocument: setActivePath,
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
    quitApplication,
  }
}
