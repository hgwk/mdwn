import { useCallback, useEffect, useRef, useState } from "react"
import { ChooseFinderIcon, CreateDocument, CreateFolder, DuplicateDocument, MoveEntry, OpenFile, OpenWorkspace, QuitApplication, ReadDocument, RenameEntry, ReopenWorkspace, ResetFinderIcon, SetFinderLabel, TrashEntry } from "../../wailsjs/go/main/App"
import { useDocumentSessions } from "@/hooks/use-document-sessions"
import { ActionBusy, ActionCancelled, useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { isSameOrDescendant, pathName, remapPath } from "@/lib/remap-path"
import type { RenameResult, WorkspaceSnapshot } from "@/types"
export type { Conflict } from "@/hooks/use-document-sessions"
export type { UnsavedAction } from "@/hooks/use-unsaved-guard"
const recentWorkspaceKey = "mdwn.recent-workspace"
/** Dismissing a native picker is not a failure, so it is not reported. Matching
    any message containing "cancel" also hid genuine errors, so this is the one
    phrase MDWN produces for it - pinned by
    internal/workspace/error_contract_test.go. */
const wasDismissed = (cause: unknown) => String(cause).includes("selection cancelled")

export function useWorkspace() {
  const sessions = useDocumentSessions()
  const [snapshot, setSnapshotState] = useState<WorkspaceSnapshot | null>(null)
  const [activePath, setActivePath] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [operationError, setOperationError] = useState<string | null>(null)
  const snapshotRef = useRef<WorkspaceSnapshot | null>(null)
  const workspaceGeneration = useRef(0)
  const { unsavedAction, resolvingUnsaved, runGuarded, resolveUnsavedAction } = useUnsavedGuard(sessions)
  const setSnapshot = useCallback((next: WorkspaceSnapshot | null) => {
    if (snapshotRef.current?.path !== next?.path) workspaceGeneration.current += 1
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
      if (!(cause instanceof ActionCancelled) && !wasDismissed(cause)) setOperationError(message)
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
    }).catch((cause) => {
      // Only forget the folder when it is actually gone. An unmounted drive or
      // a sleeping share is temporary, and losing the remembered workspace over
      // it would cost the reader their place for good.
      // Phrase pinned by internal/workspace/error_contract_test.go.
      if (String(cause).includes("workspace folder is missing")) localStorage.removeItem(recentWorkspaceKey)
      else if (!cancelled) setOperationError(String(cause))
    })
    return () => { cancelled = true }
  }, [applySnapshot, sessions.documentsRef])
  const openDocument = useCallback(async (path: string) => {
    const generation = workspaceGeneration.current
    setActivePath(path)
    if (sessions.documentsRef.current.some((document) => document.path === path)) return
    try {
      const document = await ReadDocument(path)
      if (workspaceGeneration.current !== generation) return
      sessions.replaceDocuments((current) => current.some((item) => item.path === path)
        ? current
        : [...current, { ...document, dirty: false }])
      setOperationError(null)
    } catch (cause) {
      if (workspaceGeneration.current !== generation) return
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
    const closingIndex = sessions.documentsRef.current.findIndex((document) => document.path === path)
    if (closingIndex < 0) return
    const drop = () => {
      const remaining = sessions.replaceDocuments((current) => current.filter((document) => document.path !== path))
      setActivePath((current) => current === path
        ? remaining[Math.min(closingIndex, remaining.length - 1)]?.path ?? null
        : current)
    }
    if (!(await sessions.settleMatching((document) => document.path === path))) {
      // The save cannot succeed - a read-only file, a vanished one. Closing used
      // to do nothing at all here, with no explanation and no way out, so ask.
      try {
        await runGuarded(
          { title: "Close without saving?", description: "This document could not be saved." },
          (candidate) => candidate.path === path,
          async () => drop(),
        )
      } catch {
        // Cancelled, or the reader chose to keep the buffer; leave the tab open.
      }
      return
    }
    drop()
  }, [runGuarded, sessions.documentsRef, sessions.replaceDocuments, sessions.settleMatching])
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
      // Duplicate reads the file, so the buffer has to be on disk first. When it
      // cannot get there - a read-only file, a vanished one - copying would
      // produce the bytes from before the edit, so say so rather than dropping
      // the request without a word.
      if (!(await sessions.settleMatching((entry) => entry.path === path))) {
        setOperationError(`“${pathName(path)}” could not be saved, so it was not duplicated.`)
        return
      }
      const document = await DuplicateDocument(path)
      if (snapshotRef.current) setSnapshot(await ReopenWorkspace(snapshotRef.current.path))
      sessions.replaceDocuments((current) => [...current, { ...document, dirty: false }])
      setActivePath(document.path)
      setOperationError(null)
    } catch (cause) {
      setOperationError(String(cause))
    }
  }, [sessions.replaceDocuments, sessions.settleMatching, setSnapshot])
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
      if (!(await sessions.settleMatching((document) => isSameOrDescendant(document.path, path)))) throw new Error("open documents could not be saved before rename")
      const result = await RenameEntry(path, name)
      applyPathChange(result)
      setOperationError(null)
      return result
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [applyPathChange, sessions.settleMatching])

  const createFolder = useCallback(async (parent: string, name: string) => {
    try { setSnapshot(await CreateFolder(parent, name)); setOperationError(null) }
    catch (cause) { setOperationError(String(cause)); throw cause }
  }, [setSnapshot])

  const moveEntry = useCallback(async (path: string, targetFolder: string) => {
    try {
      if (!(await sessions.settleMatching((document) => isSameOrDescendant(document.path, path)))) throw new Error("open documents could not be saved before move")
      const result = await MoveEntry(path, targetFolder)
      applyPathChange(result)
      setOperationError(null)
      return result
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [applyPathChange, sessions.settleMatching])

  const trashEntry = useCallback(async (path: string) => {
    // Trashing asks before it acts, but the editor may not have reported its
    // change yet, in which case nothing looks dirty, the prompt is skipped and
    // the bytes from before the edit go to Trash. CodeMirror reads DOM
    // mutations through an observer rather than synchronously - which is why
    // this cannot simply read state - so yield across both a frame and a task
    // to cover either way the observer is scheduled.
    //
    // This is the one place left that waits on the editor instead of asking it.
    // Making it exact needs MarkdownEditor to expose its current text, so an
    // action can read the buffer rather than wait for it to arrive.
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
    return runGuarded(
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
    })
  }, [runGuarded, sessions.documentsRef, sessions.setDocuments, setSnapshot])

  const setFinderLabel = useCallback(async (path: string, label: number) => {
    try { setSnapshot(await SetFinderLabel(path, label)); setOperationError(null) }
    catch (cause) { setOperationError(String(cause)) }
  }, [setSnapshot])

  const chooseFinderIcon = useCallback(async (path: string) => {
    try { setSnapshot(await ChooseFinderIcon(path)); setOperationError(null) }
    catch (cause) { if (!wasDismissed(cause)) setOperationError(String(cause)) }
  }, [setSnapshot])

  const resetFinderIcon = useCallback(async (path: string) => {
    try { setSnapshot(await ResetFinderIcon(path)); setOperationError(null) }
    catch (cause) { setOperationError(String(cause)) }
  }, [setSnapshot])

  const quitApplication = useCallback(() => runGuarded(
    { title: "Save changes before quitting?", description: "Unsaved changes will otherwise be discarded." },
    () => true,
    async () => QuitApplication(),
  ).catch((cause) => {
    // Closing the window lands here. A quit dropped because another prompt is
    // still waiting used to leave the reader clicking with nothing happening.
    if (cause instanceof ActionBusy) setOperationError("Answer the open prompt before quitting.")
    else if (!(cause instanceof ActionCancelled)) setOperationError(String(cause))
  }), [runGuarded])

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
    // Kept separate so a refusal that follows from a failing save is still
    // reported: the save failure owns the banner's first line.
    actionError: operationError,
    unsavedAction,
    resolvingUnsaved,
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
