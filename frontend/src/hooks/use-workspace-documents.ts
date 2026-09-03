import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import {
  ActivateOpenedFile, OpenFile, ReadDocument, ReadExternalFile, RefreshWorkspace,
} from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import { isOutsideActiveWorkspaceError, isStaleWorkspaceListingError } from "@/lib/native-error-contract"
import { insertInOpenOrder } from "@/lib/open-order"
import type { ReportOperationFailure } from "@/lib/operation-failure"
import type { DocumentSession, WorkspaceSnapshot } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"

type Sessions = ReturnType<typeof useDocumentSessions>
type RunWorkspaceOperation = <T>(operation: () => Promise<T>) => Promise<T>
type RunGuarded = <T>(
  action: { title: string; description: string },
  affected: (document: DocumentSession) => boolean,
  run: () => Promise<T>,
) => Promise<T>

interface WorkspaceDocumentOptions {
  sessions: Sessions
  workspaceGeneration: MutableRefObject<number>
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot | null) => void
  activateSnapshot: (next: WorkspaceSnapshot) => void
  setActivePath: Dispatch<SetStateAction<string | null>>
  setOperationError: ReportOperationFailure
  reportGuardFailure: (cause: unknown) => void
  runWorkspaceOperation: RunWorkspaceOperation
  runGuarded: RunGuarded
}

export function useWorkspaceDocuments(options: WorkspaceDocumentOptions) {
  const {
    sessions, workspaceGeneration, snapshotRef, setSnapshot, activateSnapshot,
    setActivePath, setOperationError, reportGuardFailure, runWorkspaceOperation, runGuarded,
  } = options
  const closingPaths = useRef(new Set<string>())
  const reopenAfterClose = useRef(new Set<string>())
  // The order the reader clicked, recorded before the read is started, so a tab
  // lands where it was asked for rather than where its read finished.
  const clickedOrder = useRef<string[]>([])
  const clickedGeneration = useRef(workspaceGeneration.current)
  const pendingClicks = useRef(new Map<string, number>())

  const finishClickedRead = useCallback((path: string, generation: number, succeeded: boolean) => {
    if (clickedGeneration.current !== generation) return
    const remaining = (pendingClicks.current.get(path) ?? 1) - 1
    if (remaining > 0) pendingClicks.current.set(path, remaining)
    else {
      pendingClicks.current.delete(path)
      if (!succeeded) clickedOrder.current = clickedOrder.current.filter((clicked) => clicked !== path)
    }
    // Once a burst has settled, loaded tabs are the order. Keeping their old
    // paths here made a later file created at a renamed path inherit that burst.
    if (pendingClicks.current.size === 0) clickedOrder.current = []
  }, [])

  const openDocument = useCallback(async (path: string) => {
    const generation = workspaceGeneration.current
    if (clickedGeneration.current !== generation) {
      clickedGeneration.current = generation
      clickedOrder.current = []
      pendingClicks.current.clear()
    }
    setActivePath(path)
    if (sessions.documentsRef.current.some((document) => document.path === path)) {
      if (closingPaths.current.has(path)) reopenAfterClose.current.add(path)
      return
    }
    if (!clickedOrder.current.includes(path)) clickedOrder.current.push(path)
    pendingClicks.current.set(path, (pendingClicks.current.get(path) ?? 0) + 1)
    let succeeded = false
    try {
      const document = await ReadDocument(path)
      if (workspaceGeneration.current !== generation) return
      sessions.replaceDocuments((current) => current.some((item) => item.path === path)
        ? current
        : insertInOpenOrder(current, { ...document, dirty: false }, clickedOrder.current))
      succeeded = true
      setOperationError(null)
    } catch (cause) {
      if (workspaceGeneration.current !== generation) return
      // A row naming a document that has gone means the listing is out of date,
      // and a fresh one is the only thing that fixes the reader's view.
      setOperationError(displayErrorMessage(cause), [path], {
        retryWorkspace: isStaleWorkspaceListingError(cause),
      })
      setActivePath((current) => current === path ? null : current)
    } finally {
      finishClickedRead(path, generation, succeeded)
    }
  }, [finishClickedRead, sessions.documentsRef, sessions.replaceDocuments, setActivePath, setOperationError, workspaceGeneration])

  const openFile = useCallback(async (path: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const opened = await OpenFile(path)
        if (snapshotRef.current) {
          try {
            const document = await ReadExternalFile(path, opened.documentIdentity)
            const active = await RefreshWorkspace()
            setSnapshot(active)
            sessions.replaceDocuments((current) => {
              const existing = current.find((item) => item.path === document.path)
              if (existing?.dirty) return current
              if (!existing) return [...current, { ...document, dirty: false }]
              return current.map((item) => item.path === document.path
                ? { ...document, dirty: false }
                : item)
            })
            setActivePath(document.path)
            return
          } catch (cause) {
            if (!isOutsideActiveWorkspaceError(cause)) throw cause
          }
        }
        await runGuarded(
          { title: "Save changes before opening this file?", description: "Opening it will switch to a different folder." },
          () => true,
          async () => {
            const activated = await ActivateOpenedFile(
              path, opened.workspaceIdentity, opened.documentIdentity,
            )
            activateSnapshot(activated.workspace)
            sessions.setDocuments([{ ...activated.document, dirty: false }])
            setActivePath(activated.document.path)
          },
        )
      })
      setOperationError(null)
    } catch (cause) {
      reportGuardFailure(cause)
    }
  }, [activateSnapshot, reportGuardFailure, runGuarded, runWorkspaceOperation, sessions.replaceDocuments, sessions.setDocuments, setActivePath, setOperationError, setSnapshot, snapshotRef])

  const closeDocument = useCallback(async (path: string) => {
    if (closingPaths.current.has(path)) return
    const closingIndex = sessions.documentsRef.current.findIndex((document) => document.path === path)
    if (closingIndex < 0) return
    closingPaths.current.add(path)
    const drop = () => {
      if (reopenAfterClose.current.delete(path)) {
        setActivePath(path)
        return
      }
      // Forgotten on close, so opening it again puts its tab at the end rather
      // than back in the slot it held in some earlier burst.
      clickedOrder.current = clickedOrder.current.filter((open) => open !== path)
      const remaining = sessions.removeDocuments((document) => document.path === path)
      setActivePath((current) => current === path
        ? remaining[Math.min(closingIndex, remaining.length - 1)]?.path ?? null
        : current)
    }
    try {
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
    } finally {
      closingPaths.current.delete(path)
      if (reopenAfterClose.current.delete(path)) setActivePath(path)
    }
  }, [reportGuardFailure, runGuarded, sessions.documentsRef, sessions.removeDocuments, sessions.settleMatching, setActivePath])

  return { openDocument, openFile, closeDocument }
}
