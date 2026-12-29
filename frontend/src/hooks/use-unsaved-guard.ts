import { useCallback, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { PATIENCE_MS, useWaitingQuestion, type Wait, type Waiting } from "@/hooks/use-waiting-question"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import type { DocumentSession } from "@/types"
import { ActionCancelled } from "@/lib/action-cancelled"
import { actionBusyMessage, guardedSaveFailureMessage } from "@/lib/guarded-save-message"
import { typedOnTheWay } from "@/lib/held-typing"
import { keepTypedOnTheWay, stopAwaiting, typingIsKept } from "@/lib/unopened-typing"

export interface UnsavedAction {
  title: string
  description: string
  documentNames: string[]
  /** Those with nothing unsaved but no file either: closing them loses the text. */
  goneNames?: string[]
  /** Nothing to answer yet: the disk has not. */
  waiting?: Waiting
}

type UnsavedChoice = "save" | "discard" | "cancel"
type Sessions = ReturnType<typeof useDocumentSessions>
/** Calls `begin` just before what cannot be taken back. */
export type Run<T> = (begin: Wait["begin"]) => Promise<T>
type GuardedAction = {
  affected: (document: DocumentSession) => boolean
  /** The documents the question names, by the session each one is. */
  asked: Set<number | undefined>
  run: Run<unknown>
  action: Pick<UnsavedAction, "title" | "description">
  onWaiting?: () => void
  resolve: (value: unknown) => void
  reject: (cause: unknown) => void
  discardBaseline: ReturnType<Sessions["capturePersisted"]>
}

/** The question that comes up at PATIENCE_MS has been there long enough to be
    read, and answered with Stop Waiting. */
const TOLD_MS = PATIENCE_MS + 3000

export { ActionCancelled }
export class GuardedSaveFailure extends Error {
  constructor(message: string, readonly relatedPaths: string[]) { super(message) }
}

/** A second guarded action was requested while one was still awaiting an
    answer. Distinct from a cancellation so callers can tell the reader why
    nothing happened instead of dropping the request, which is a type rather
    than a message so the distinction cannot rot. */
export class ActionBusy extends ActionCancelled {}

/** Whether a rejection is the reader answering "no" rather than something going
    wrong, and so has nothing to report.
 *
 *  reportGuardFailure already makes this distinction for the workspace strip,
 *  and its comment says why it matters: the strip and a dialog that also shows
 *  the reason must not come to say different things about one event. Cancelling
 *  the unsaved-work guard rejected the trash with ActionCancelled, whose message
 *  is the internal "action cancelled" - the strip passed it over and the trash
 *  prompt printed it in a role=alert, as though the trash had failed.
 *
 *  ActionBusy is a cancellation too, and it is not silent: its message is a
 *  sentence written for the reader. */
export function cancelledByTheReader(cause: unknown): boolean {
  return cause instanceof ActionCancelled && !(cause instanceof ActionBusy)
}

export function useUnsavedGuard(sessions: Sessions) {
  const [unsavedAction, setUnsavedAction] = useState<UnsavedAction | null>(null)
  const [resolvingUnsaved, setResolvingUnsaved] = useState(false)
  const guardedAction = useRef<GuardedAction | null>(null)
  const resolving = useRef(false)
  const { waiting, waitFor, stopWaiting } = useWaitingQuestion()

  const lock = useCallback(() => {
    resolving.current = true
    flushSync(() => setResolvingUnsaved(true))
  }, [])
  const unlock = useCallback(() => {
    resolving.current = false
    setResolvingUnsaved(false)
  }, [])

  const needsAnswer = useCallback((document: DocumentSession) =>
    document.dirty || sessions.isGone(document.path), [sessions.isGone])

  const askFirst = useCallback(<T,>(
    action: Pick<UnsavedAction, "title" | "description">,
    affected: (document: DocumentSession) => boolean,
    run: Run<T>,
    onWaiting?: () => void,
  ): Promise<T> => {
    if (guardedAction.current || resolving.current) {
      // The message is the reader's, not a note to whoever wrote this: the
      // dialogs show it. See lib/guarded-save-message.
      return Promise.reject(new ActionBusy(actionBusyMessage(Boolean(guardedAction.current))))
    }
    let affectedDocuments = sessions.documentsRef.current.filter(affected)
    let dirty = affectedDocuments.filter(needsAnswer)
    if (!dirty.length) {
      // A native workspace mutation can take seconds on a network folder. Make
      // the whole React surface inert before starting it, then check the source
      // refs once more after that synchronous commit. Without this lock, an edit
      // made while a clean fast-path action was running could be erased by the
      // folder switch or by removing a document that had just gone to Trash.
      lock()
      affectedDocuments = sessions.documentsRef.current.filter(affected)
      dirty = affectedDocuments.filter(needsAnswer)
      if (!dirty.length) {
        return waitFor(action, ({ begin }) => run(begin), onWaiting, unlock)
      }
      flushSync(unlock)
    }
    const goneNames = dirty.filter((document) => !document.dirty).map((document) => document.name)
    // On screen before anything else runs: while it is, nothing from outside is
    // taken into an edit, which discarding would then take out of the file.
    flushSync(() => setUnsavedAction({
      ...action, documentNames: dirty.filter((document) => document.dirty).map((document) => document.name),
      ...(goneNames.length ? { goneNames } : {}),
    }))
    return new Promise<T>((resolve, reject) => {
      guardedAction.current = {
        affected,
        asked: new Set(dirty.map((document) => sessions.sessionIdForPath(document.path))),
        run, action, onWaiting,
        resolve: (value) => resolve(value as T),
        reject,
        discardBaseline: sessions.capturePersisted(dirty.map((document) => document.path)),
      }
    })
  }, [lock, needsAnswer, sessions.capturePersisted, sessions.documentsRef, sessions.sessionIdForPath, unlock, waitFor])

  /** Runs an action over open documents once what they hold is on disk. MDWN
      saves by itself, so an edit it has not come to yet is saved here rather
      than asked about; the question is left for what cannot be saved. */
  const runGuarded = useCallback(<T,>(
    action: Pick<UnsavedAction, "title" | "description">,
    affected: (document: DocumentSession) => boolean,
    run: Run<T>,
    /** For whoever else is waiting on this, once it takes long. */
    onWaiting?: () => void,
  ): Promise<T> => {
    const open = sessions.documentsRef.current.filter(affected)
    const gone = open.filter((document) => sessions.isGone(document.path)).map((document) => document.path)
    // One whose save was stopped needs the reader, and trying again would not help.
    const canBeSaved = (document: DocumentSession) =>
      affected(document) && document.dirty && !sessions.isGone(document.path) && !sessions.hasSaveIssue(document.path)
    /** Words for a document on its way are in none yet. They are once it comes. */
    const typedOn = () => typedOnTheWay().filter((path) => affected({ path } as DocumentSession))
    if (guardedAction.current || resolving.current || !(gone.length || open.some(canBeSaved) || typedOn().length)) return askFirst(action, affected, run, onWaiting)
    lock()
    const settle = async (wait: Wait) => {
      keepTypedOnTheWay(typedOn())
      const since = Date.now()
      while (typedOn().length && !wait.calledOff()) {
        // Better in the document, but a drive may never answer.
        if (Date.now() - since > TOLD_MS && typedOn().every(typingIsKept)) stopAwaiting(typedOn())
        else await new Promise((resolve) => { window.setTimeout(resolve, 50) })
      }
      // A file that has come back since is no reason to ask.
      if (gone.length) await sessions.recheckGone(gone)
      if (sessions.documentsRef.current.some(canBeSaved)) await sessions.settleMatching(canBeSaved)
    }
    return waitFor(action, settle, onWaiting, unlock).then(() => askFirst(action, affected, run, onWaiting))
  }, [askFirst, lock, sessions.documentsRef, sessions.hasSaveIssue, sessions.isGone, sessions.recheckGone, sessions.settleMatching, unlock, waitFor])

  const saveAll = useCallback(async (matches: (document: DocumentSession) => boolean) => {
    const saved = await sessions.settleMatching(matches)
    const blocked = sessions.documentsRef.current
      .filter((document) => matches(document) && (needsAnswer(document) || sessions.hasSaveIssue(document.path)))
    if (saved && !blocked.length) return
    // The banner above already says why the save failed. What is missing is
    // that the action did not happen, and which documents stopped it - see
    // lib/guarded-save-message, which is also where the restatement this
    // line used to make is written down.
    throw new GuardedSaveFailure(
      guardedSaveFailureMessage(blocked.map((document) => document.name)),
      blocked.map((document) => document.path),
    )
  }, [needsAnswer, sessions.documentsRef, sessions.hasSaveIssue, sessions.settleMatching])

  const resolveUnsavedAction = useCallback(async (choice: UnsavedChoice) => {
    if (choice === "cancel" && stopWaiting()) return
    const pending = guardedAction.current
    if (!pending || resolving.current) return
    resolving.current = true
    setResolvingUnsaved(true)
    let resume = () => {}
    try {
      if (choice === "cancel") {
        guardedAction.current = null
        setUnsavedAction(null)
        pending.reject(new ActionCancelled("action cancelled"))
        return
      }

      const result = await waitFor(pending.action, async (wait) => {
        if (choice === "save") {
          // Saving one whose file is gone is writing it back, which only an answer
          // like this may do. The rest have nothing to write back.
          for (const { path } of sessions.documentsRef.current.filter(pending.affected)) {
            if (!wait.calledOff()) await sessions.restoreDocument(path)
          }
          await saveAll(pending.affected)
        } else {
          // A key can land in another document just as the question comes up. The
          // answer is not about that one.
          await saveAll((document) => pending.affected(document) && document.dirty && !pending.asked.has(sessions.sessionIdForPath(document.path)))
          resume = await sessions.suspendAndRollbackSaves(pending.discardBaseline, wait)
        }
        if (wait.calledOff()) throw new ActionCancelled("action cancelled")
        return pending.run(wait.begin)
      }, pending.onWaiting)
      guardedAction.current = null
      setUnsavedAction(null)
      pending.resolve(result)
    } catch (cause) {
      guardedAction.current = null
      setUnsavedAction(null)
      pending.reject(cause)
    } finally {
      resume()
      resolving.current = false
      setResolvingUnsaved(false)
    }
  }, [saveAll, sessions.documentsRef, sessions.restoreDocument, sessions.sessionIdForPath, sessions.suspendAndRollbackSaves, stopWaiting, waitFor])

  return {
    unsavedAction: waiting ? { ...waiting.action, documentNames: [], waiting: waiting.state } : unsavedAction,
    resolvingUnsaved, runGuarded, resolveUnsavedAction,
  }
}
