import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import {
  ActivateOpenedFile, OpenFile, ReadDocument, ReadExternalFile, RefreshWorkspace,
} from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import type { Opening } from "@/hooks/use-opening-document"
import { cancelledByTheReader, type Run } from "@/hooks/use-unsaved-guard"
import { isLostWorkspaceError, isOutsideActiveWorkspaceError, isStaleWorkspaceListingError } from "@/lib/native-error-contract"
import { insertInOpenOrder } from "@/lib/open-order"
import type { ReportOperationFailure } from "@/lib/operation-failure"
import type { DocumentSession, WorkspaceSnapshot } from "@/types"
import { ReaderWentOn } from "@/lib/action-cancelled"
import { displayErrorMessage } from "@/lib/go-error-message"
import { PATIENCE_MS, readerIsTyping } from "@/lib/reader-typing"
import { keepUnopened, withSentence } from "@/lib/unopened-typing"
import { typedForIn } from "@/lib/workspace-snapshot"
import { t } from "@/lib/i18n"

type Sessions = ReturnType<typeof useDocumentSessions>
type RunWorkspaceOperation = <T>(operation: () => Promise<T>) => Promise<T>
type RunGuarded = <T>(
  action: { title: string; description: string },
  affected: (document: DocumentSession) => boolean,
  run: Run<T>,
) => Promise<T>

interface WorkspaceDocumentOptions {
  sessions: Sessions
  workspaceGeneration: MutableRefObject<number>
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot | null) => void
  activateSnapshot: (next: WorkspaceSnapshot) => void
  setActivePath: Dispatch<SetStateAction<string | null>>
  beginOpening: (path: string, forReader: boolean) => Opening
  setOperationError: ReportOperationFailure
  clearsFailureSoFar: () => () => void
  reportGuardFailure: (cause: unknown) => void
  runWorkspaceOperation: RunWorkspaceOperation
  runGuarded: RunGuarded
}

export function useWorkspaceDocuments(options: WorkspaceDocumentOptions) {
  const {
    sessions, workspaceGeneration, snapshotRef, setSnapshot, activateSnapshot,
    setActivePath, beginOpening, setOperationError, clearsFailureSoFar, reportGuardFailure, runWorkspaceOperation, runGuarded,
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
    if (sessions.documentsRef.current.some((document) => document.path === path)) {
      setActivePath(path)
      if (closingPaths.current.has(path)) reopenAfterClose.current.add(path)
      return
    }
    if (!clickedOrder.current.includes(path)) clickedOrder.current.push(path)
    pendingClicks.current.set(path, (pendingClicks.current.get(path) ?? 0) + 1)
    let succeeded = false
    const opening = beginOpening(path, true)
    const typedFor = typedForIn(snapshotRef.current, path)
    const keepTyped = () => keepUnopened(path, typedFor)
    const clearFailure = clearsFailureSoFar()
    try {
      const document = await ReadDocument(path)
      if (workspaceGeneration.current !== generation) return void keepTyped()
      sessions.replaceDocuments((current) => current.some((item) => item.path === path)
        ? current
        : insertInOpenOrder(current, { ...document, dirty: false }, clickedOrder.current))
      opening.arrived(path, () => sessions.documentsRef.current.some((item) => item.path === path))
      succeeded = true
      clearFailure()
    } catch (cause) {
      if (workspaceGeneration.current !== generation) return void keepTyped()
      await opening.refused()
      const typed = await keepTyped()
      if (workspaceGeneration.current !== generation) return
      // A row naming a document that has gone means the listing is out of date,
      // and a fresh one is the only thing that fixes the reader's view.
      setOperationError(withSentence(displayErrorMessage(cause), typed), [path], {
        retryWorkspace: isStaleWorkspaceListingError(cause),
      })
    } finally {
      opening.ended()
      finishClickedRead(path, generation, succeeded)
    }
  }, [beginOpening, clearsFailureSoFar, finishClickedRead, sessions.documentsRef, sessions.replaceDocuments, setActivePath, setOperationError, workspaceGeneration])

  /** Opens a file from outside the window, and says what became of it for
      whoever asked from there. The reader is told here either way. */
  const openFile = useCallback(async (path: string): Promise<{ path?: string; failure?: string }> => {
    let opening: Opening | undefined
    const clearFailure = clearsFailureSoFar()
    const until = Date.now() + PATIENCE_MS
    /** Answers with nothing when it is to be tried again once the reader pauses:
        not waited for in here, where every other operation would wait as well. */
    const attempt = () => runWorkspaceOperation(async () => {
        // From its turn on: a folder opened before it leaves nothing on its way.
        const asked = opening = beginOpening(path, false)
        const opened = await OpenFile(path)
        if (snapshotRef.current) {
          try {
            const before = sessions.documentsRef.current
            const document = await ReadExternalFile(path, opened.documentIdentity)
            const active = await RefreshWorkspace()
            setSnapshot(active)
            sessions.replaceText((current) => {
              const existing = current.find((item) => item.path === document.path)
              // Typed into since the file was read, and perhaps saved.
              if (existing && (existing.dirty || !before.includes(existing))) return current
              if (!existing) return [...current, { ...document, dirty: false }]
              // Null while the file may be halfway written: it is looked at again.
              const next = sessions.fromDisk(existing, document)
              return next ? current.map((item) => item === existing ? next : item) : current
            })
            asked.arrived(document.path, () => sessions.documentsRef.current.some(({ path }) => path === document.path))
            return document.path
          } catch (cause) {
            // With the folder in front gone, any other is a way on from it.
            if (!isOutsideActiveWorkspaceError(cause) && !isLostWorkspaceError(cause)) throw cause
          }
        }
        if (snapshotRef.current && (asked.behind || readerIsTyping())) return undefined
        asked.ended()
        return runGuarded(
          { title: t("Save changes before opening this file?"), description: t("Opening it will switch to a different folder.") },
          () => true,
          async (begin) => {
            begin()
            const activated = await ActivateOpenedFile(
              path, opened.workspaceIdentity, opened.documentIdentity,
            )
            activateSnapshot(activated.workspace)
            sessions.setDocuments([{ ...activated.document, dirty: false }])
            setActivePath(activated.document.path)
            return activated.document.path
          },
        )
      })
    try {
      let openedPath = await attempt()
      while (openedPath === undefined) {
        await opening?.readerPaused(until)
        openedPath = await attempt()
      }
      clearFailure()
      return { path: openedPath }
    } catch (cause) {
      reportGuardFailure(cause)
      if (cause instanceof ReaderWentOn) return { failure: cause.message }
      return { failure: cancelledByTheReader(cause) ? "it was cancelled in the MDWN window" : displayErrorMessage(cause) }
    } finally {
      opening?.ended()
    }
  }, [activateSnapshot, beginOpening, clearsFailureSoFar, reportGuardFailure, runGuarded, runWorkspaceOperation, sessions.replaceText, sessions.setDocuments, setActivePath, setOperationError, setSnapshot, snapshotRef])

  /** The documents open at these paths now, wherever they are when it is asked:
      another program can rename a file while the reader is being asked. */
  const openAt = useCallback((paths: string[]) => {
    const asked = new Set(paths.map(sessions.sessionIdForPath))
    return (document: DocumentSession) => asked.has(sessions.sessionIdForPath(document.path))
  }, [sessions.sessionIdForPath])

  const closeDocument = useCallback(async (path: string) => {
    if (closingPaths.current.has(path)) {
      // Clicked again while it was closing, and closed after all.
      reopenAfterClose.current.delete(path)
      return
    }
    const closingIndex = sessions.documentsRef.current.findIndex((document) => document.path === path)
    if (closingIndex < 0) return
    closingPaths.current.add(path)
    const closing = openAt([path])
    const drop = () => {
      const now = sessions.documentsRef.current.find(closing)?.path
      if (reopenAfterClose.current.delete(path)) {
        setActivePath(path)
        return
      }
      // Forgotten on close, so opening it again puts its tab at the end rather
      // than back in the slot it held in some earlier burst.
      clickedOrder.current = clickedOrder.current.filter((open) => open !== path)
      const remaining = sessions.removeDocuments(closing)
      setActivePath((current) => current === now
        ? remaining[Math.min(closingIndex, remaining.length - 1)]?.path ?? null
        : current)
    }
    try {
      const settled = await sessions.settleMatching(closing)
      if (!settled || sessions.isGone(path)) {
        try {
          await runGuarded(
            { title: t("Close without saving?"), description: "" },
            closing,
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
  }, [openAt, reportGuardFailure, runGuarded, sessions.documentsRef, sessions.isGone, sessions.removeDocuments, sessions.settleMatching, setActivePath])

  /** Several at once, with one question for all that cannot be saved. Kept back,
      none of them closes. */
  const closeDocuments = useCallback(async (paths: string[]) => {
    if (paths.length === 1) return closeDocument(paths[0])
    const closing = openAt(paths)
    await sessions.settleMatching(closing)
    const blocked = sessions.documentsRef.current
      .filter((document) => closing(document) && (document.dirty || sessions.isGone(document.path)))
    if (!blocked.length) {
      for (const path of paths) await closeDocument(path)
      return
    }
    try {
      await runGuarded(
        { title: t("Close {count} documents without saving?", { count: paths.length }), description: "" },
        closing,
        async () => {
          clickedOrder.current = clickedOrder.current.filter((open) => !paths.includes(open))
          const open = sessions.documentsRef.current
          const asked = new Set(open.filter(closing))
          const remaining = sessions.removeDocuments(closing)
          setActivePath((current) => {
            const at = open.findIndex((document) => document.path === current)
            if (at < 0 || !asked.has(open[at])) return current
            const before = open.slice(0, at).filter((document) => !asked.has(document))
            return remaining[Math.min(before.length, remaining.length - 1)]?.path ?? null
          })
        },
      )
    } catch (cause) { reportGuardFailure(cause) }
  }, [closeDocument, openAt, reportGuardFailure, runGuarded, sessions.documentsRef, sessions.isGone, sessions.removeDocuments, sessions.settleMatching, setActivePath])

  return { openDocument, openFile, closeDocument, closeDocuments }
}
