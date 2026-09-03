import { useCallback, useRef, useState } from "react"
import { flushSync } from "react-dom"

import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import type { DocumentSession } from "@/types"
import { actionBusyMessage, guardedSaveFailureMessage } from "@/lib/guarded-save-message"

export interface UnsavedAction {
  title: string
  description: string
  documentNames: string[]
}

type UnsavedChoice = "save" | "discard" | "cancel"
type Sessions = ReturnType<typeof useDocumentSessions>
type GuardedAction = {
  affected: (document: DocumentSession) => boolean
  run: () => Promise<unknown>
  resolve: (value: unknown) => void
  reject: (cause: unknown) => void
  discardBaseline: ReturnType<Sessions["capturePersisted"]>
}

export class ActionCancelled extends Error {}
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

  const runGuarded = useCallback(<T,>(
    action: Omit<UnsavedAction, "documentNames">,
    affected: (document: DocumentSession) => boolean,
    run: () => Promise<T>,
  ): Promise<T> => {
    if (guardedAction.current || resolving.current) {
      // The message is the reader's, not a note to whoever wrote this: the
      // dialogs show it. See lib/guarded-save-message.
      return Promise.reject(new ActionBusy(actionBusyMessage(Boolean(guardedAction.current))))
    }
    let affectedDocuments = sessions.documentsRef.current.filter(affected)
    let dirty = affectedDocuments.filter((document) => document.dirty)
    if (!dirty.length) {
      // A native workspace mutation can take seconds on a network folder. Make
      // the whole React surface inert before starting it, then check the source
      // refs once more after that synchronous commit. Without this lock, an edit
      // made while a clean fast-path action was running could be erased by the
      // folder switch or by removing a document that had just gone to Trash.
      resolving.current = true
      flushSync(() => setResolvingUnsaved(true))
      affectedDocuments = sessions.documentsRef.current.filter(affected)
      dirty = affectedDocuments.filter((document) => document.dirty)
      if (!dirty.length) {
        return (async () => {
          try {
            return await run()
          } finally {
            resolving.current = false
            setResolvingUnsaved(false)
          }
        })()
      }
      resolving.current = false
      flushSync(() => setResolvingUnsaved(false))
    }
    setUnsavedAction({ ...action, documentNames: dirty.map((document) => document.name) })
    return new Promise<T>((resolve, reject) => {
      guardedAction.current = {
        affected,
        run,
        resolve: (value) => resolve(value as T),
        reject,
        discardBaseline: sessions.capturePersisted(affectedDocuments.map((document) => document.path)),
      }
    })
  }, [sessions.capturePersisted, sessions.documentsRef])

  const resolveUnsavedAction = useCallback(async (choice: UnsavedChoice) => {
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

      if (choice === "save") {
        if (!(await sessions.settleMatching(pending.affected))) {
          // The banner above already says why the save failed. What is missing is
          // that the action did not happen, and which documents stopped it - see
          // lib/guarded-save-message, which is also where the restatement this
          // line used to make is written down.
          const blocked = sessions.documentsRef.current
            .filter((document) => pending.affected(document) && document.dirty)
          throw new GuardedSaveFailure(
            guardedSaveFailureMessage(blocked.map((document) => document.name)),
            blocked.map((document) => document.path),
          )
        }
      } else {
        resume = await sessions.suspendAndRollbackSaves(pending.discardBaseline)
      }

      const result = await pending.run()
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
  }, [sessions.documentsRef, sessions.settleMatching, sessions.suspendAndRollbackSaves])

  return { unsavedAction, resolvingUnsaved, runGuarded, resolveUnsavedAction }
}
