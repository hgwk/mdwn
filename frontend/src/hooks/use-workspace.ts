import { useCallback, useEffect, useRef, useState } from "react"
import { InspectEntry, OpenFile, OpenWorkspace, QuitApplication, ReadDocument, ReopenWorkspace, TrashEntry } from "../../wailsjs/go/main/App"
import { useDocumentAutosave } from "@/hooks/use-document-autosave"
import { useDocumentSessions } from "@/hooks/use-document-sessions"
import { ActionBusy, ActionCancelled, useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { useWorkspaceEntryActions } from "@/hooks/use-workspace-entry-actions"
import { useWorkspaceOperationQueue } from "@/hooks/use-workspace-operation-queue"
import { isSameOrDescendant } from "@/lib/remap-path"
import { findWorkspaceEntry, workspaceEntries } from "@/lib/workspace-snapshot"
import type { TrashTarget, WorkspaceEntry, WorkspaceSnapshot } from "@/types"
export type { Conflict } from "@/hooks/use-document-sessions"
export type { UnsavedAction } from "@/hooks/use-unsaved-guard"
const recentWorkspaceKey = "mdwn.recent-workspace"
const wasDismissed = (cause: unknown) => String(cause).includes("selection cancelled")
export function useWorkspace() {
  const sessions = useDocumentSessions()
  const [snapshot, setSnapshotState] = useState<WorkspaceSnapshot | null>(null)
  const [activePath, setActivePath] = useState<string | null>(null)
  const [busyCount, setBusyCount] = useState(0)
  const [operationError, setOperationError] = useState<string | null>(null)
  const snapshotRef = useRef<WorkspaceSnapshot | null>(null)
  const workspaceGeneration = useRef(0)
  const snapshotGeneration = useRef(0)
  const trashInspection = useRef(0)
  const runWorkspaceOperation = useWorkspaceOperationQueue()
  const { unsavedAction, resolvingUnsaved, runGuarded, resolveUnsavedAction } = useUnsavedGuard(sessions)
  useDocumentAutosave(sessions)
  const setSnapshot = useCallback((next: WorkspaceSnapshot | null) => {
    if (snapshotRef.current?.path !== next?.path) workspaceGeneration.current += 1
    if (snapshotRef.current !== next) snapshotGeneration.current += 1
    snapshotRef.current = next
    setSnapshotState(next)
  }, [])
  const entryActions = useWorkspaceEntryActions({
    sessions, snapshotRef, setSnapshot, setActivePath, setOperationError, runWorkspaceOperation,
  })
  const reportGuardFailure = useCallback((cause: unknown) => {
    if (cause instanceof ActionBusy) setOperationError("Answer the open prompt before continuing.")
    else if (!(cause instanceof ActionCancelled)) setOperationError(String(cause))
  }, [])
  const applySnapshot = useCallback((next: WorkspaceSnapshot) => {
    setSnapshot(next)
    sessions.setDocuments([])
    setActivePath(null)
    setOperationError(null)
    localStorage.setItem(recentWorkspaceKey, next.path)
  }, [sessions.setDocuments, setSnapshot])
  const openWorkspace = useCallback(async () => {
    setBusyCount((current) => current + 1)
    try {
      await runWorkspaceOperation(async () => {
        const selected = await OpenWorkspace()
        await runGuarded(
          { title: "Save changes before switching folders?", description: "Unsaved changes will otherwise be discarded." },
          () => true,
          async () => {
            const active = await ReopenWorkspace(selected.path)
            applySnapshot(active)
          },
        )
      })
    } catch (cause) {
      if (!wasDismissed(cause)) reportGuardFailure(cause)
    } finally {
      setBusyCount((current) => Math.max(0, current - 1))
    }
  }, [applySnapshot, reportGuardFailure, runGuarded, runWorkspaceOperation])
  useEffect(() => {
    const recent = localStorage.getItem(recentWorkspaceKey)
    if (!recent) return
    let cancelled = false
    runWorkspaceOperation(async () => {
      const next = await ReopenWorkspace(recent)
      if (!cancelled && !snapshotRef.current && !sessions.documentsRef.current.length) applySnapshot(next)
    }).catch((cause) => {
      if (String(cause).includes("workspace folder is missing")) localStorage.removeItem(recentWorkspaceKey)
      else if (!cancelled) setOperationError(String(cause))
    })
    return () => { cancelled = true }
  }, [applySnapshot, runWorkspaceOperation, sessions.documentsRef])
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
      await runWorkspaceOperation(async () => {
        const opened = await OpenFile(path)
        if (opened.workspace.path === snapshotRef.current?.path) {
          const active = await ReopenWorkspace(opened.workspace.path)
          setSnapshot(active)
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
            const active = await ReopenWorkspace(opened.workspace.path)
            setSnapshot(active)
            sessions.setDocuments([{ ...opened.document, dirty: false }])
            setActivePath(opened.document.path)
            localStorage.setItem(recentWorkspaceKey, active.path)
          },
        )
      })
      setOperationError(null)
    } catch (cause) {
      reportGuardFailure(cause)
    }
  }, [reportGuardFailure, runGuarded, runWorkspaceOperation, sessions.replaceDocuments, sessions.setDocuments, setSnapshot])
  const closeDocument = useCallback(async (path: string) => {
    const closingIndex = sessions.documentsRef.current.findIndex((document) => document.path === path)
    if (closingIndex < 0) return
    const drop = () => {
      const remaining = sessions.removeDocuments((document) => document.path === path)
      setActivePath((current) => current === path
        ? remaining[Math.min(closingIndex, remaining.length - 1)]?.path ?? null
        : current)
    }
    if (!(await sessions.settleMatching((document) => document.path === path))) {
      try {
        await runGuarded(
          { title: "Close without saving?", description: "This document could not be saved." },
          (candidate) => candidate.path === path,
          async () => drop(),
        )
      } catch (cause) { reportGuardFailure(cause) }
      return
    }
    drop()
  }, [reportGuardFailure, runGuarded, sessions.documentsRef, sessions.removeDocuments, sessions.settleMatching])
  const inspectTrashTarget = useCallback(async (entry: WorkspaceEntry): Promise<TrashTarget | null> => {
    const request = ++trashInspection.current
    const workspaceAtStart = workspaceGeneration.current
    const snapshotAtStart = snapshotGeneration.current
    const originalSnapshot = snapshotRef.current
    const originalEntry = originalSnapshot ? findWorkspaceEntry(workspaceEntries(originalSnapshot), entry.path) : null
    if (!originalSnapshot || originalEntry !== entry) return null
    try {
      const identity = await runWorkspaceOperation(() => InspectEntry(entry.path))
      const stale = request !== trashInspection.current
        || workspaceGeneration.current !== workspaceAtStart
        || snapshotGeneration.current !== snapshotAtStart
        || snapshotRef.current !== originalSnapshot
      if (stale) return null
      setOperationError(null)
      return { entry, identity }
    } catch (cause) {
      const current = request === trashInspection.current
        && workspaceGeneration.current === workspaceAtStart
        && snapshotGeneration.current === snapshotAtStart
        && snapshotRef.current === originalSnapshot
      if (current) {
        setOperationError(String(cause))
      }
      return null
    }
  }, [runWorkspaceOperation])
  const trashEntry = useCallback(async (path: string, expectedIdentity: string) => {
    const workspaceAtStart = workspaceGeneration.current
    const snapshotAtStart = snapshotGeneration.current
    const originalSnapshot = snapshotRef.current
    const originalEntry = originalSnapshot && originalSnapshot.path !== path
      ? findWorkspaceEntry(workspaceEntries(originalSnapshot), path)
      : null
    if (originalSnapshot && originalSnapshot.path !== path && !originalEntry) {
      const cause = new Error("The item is no longer in this workspace.")
      setOperationError(cause.message)
      throw cause
    }
    const assertCurrentTarget = () => {
      const current = snapshotRef.current
      const unchanged = workspaceGeneration.current === workspaceAtStart
        && snapshotGeneration.current === snapshotAtStart
        && current === originalSnapshot
      const sameTarget = !originalSnapshot || (originalSnapshot.path === path
        ? current === originalSnapshot
        : findWorkspaceEntry(current ? workspaceEntries(current) : undefined, path) === originalEntry)
      if (!unchanged || !sameTarget) throw new Error("The item changed before it could be moved to Trash.")
    }
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
    try { assertCurrentTarget() } catch (cause) { reportGuardFailure(cause); throw cause }
    return runGuarded(
    { title: "Save changes before moving to Trash?", description: "Open documents inside this item have unsaved changes." },
    (document) => isSameOrDescendant(document.path, path),
    async () => {
      const result = await runWorkspaceOperation(async () => {
        assertCurrentTarget()
        const moved = await TrashEntry(path, expectedIdentity)
        assertCurrentTarget()
        return moved
      })
      setSnapshot(result.workspace)
      sessions.removeDocuments((document) => isSameOrDescendant(document.path, result.path))
      setActivePath((current) => current && isSameOrDescendant(current, result.path) ? null : current)
      setOperationError(null)
      return result
    },
    ).catch((cause) => {
      reportGuardFailure(cause)
      throw cause
    })
  }, [reportGuardFailure, runGuarded, runWorkspaceOperation, sessions.removeDocuments, setSnapshot])
  const quitApplication = useCallback(() => runGuarded(
    { title: "Save changes before quitting?", description: "Unsaved changes will otherwise be discarded." },
    () => true,
    async () => QuitApplication(),
  ).catch((cause) => {
    reportGuardFailure(cause)
  }), [reportGuardFailure, runGuarded])
  const dismissError = useCallback(() => {
    setOperationError(null)
    sessions.dismissSaveErrors()
  }, [sessions.dismissSaveErrors])
  return {
    ...sessions, snapshot, activePath, busy: busyCount > 0,
    error: (activePath ? sessions.saveFailures[activePath] : undefined) ?? sessions.saveErrors[0] ?? operationError,
    actionError: operationError, unsavedAction, resolvingUnsaved, resolveUnsavedAction, dismissError,
    openWorkspace, openDocument, openFile, activateDocument: setActivePath, closeDocument,
    ...entryActions, inspectTrashTarget, trashEntry, quitApplication,
  }
}
