import { useCallback, useRef, useState } from "react"

import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import type { DocumentSession } from "@/types"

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

/** A second guarded action was requested while one was still awaiting an
    answer. Distinct from a cancellation so callers can tell the reader why
    nothing happened instead of dropping the request, which is a type rather
    than a message so the distinction cannot rot. */
export class ActionBusy extends ActionCancelled {}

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
    const affectedDocuments = sessions.documentsRef.current.filter(affected)
    const dirty = affectedDocuments.filter((document) => document.dirty)
    if (!dirty.length) return run()
    if (guardedAction.current) return Promise.reject(new ActionBusy("another action is awaiting confirmation"))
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
  }, [sessions.documentsRef])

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

      const affected = sessions.documentsRef.current.filter(pending.affected)
      if (choice === "save") {
        const paths = affected.filter((document) => document.dirty).map((document) => document.path)
        if (!(await sessions.saveDocuments(paths))) {
          guardedAction.current = null
          setUnsavedAction(null)
          // The banner above already says why the save failed. What is missing
          // is which document stopped the action the reader asked for.
          const blocking = sessions.documentsRef.current
            .filter((document) => paths.includes(document.path) && document.dirty)
            .map((document) => `“${document.name}”`)
          pending.reject(new Error(blocking.length
            ? `${blocking.join(", ")} could not be saved, so nothing was changed.`
            : "A document could not be saved, so nothing was changed."))
          return
        }
      } else {
        resume = await sessions.suspendAndRollbackSaves(pending.discardBaseline)
      }

      guardedAction.current = null
      setUnsavedAction(null)
      try {
        pending.resolve(await pending.run())
      } catch (cause) {
        pending.reject(cause)
      }
    } catch (cause) {
      guardedAction.current = null
      setUnsavedAction(null)
      pending.reject(cause)
    } finally {
      resume()
      resolving.current = false
      setResolvingUnsaved(false)
    }
  }, [sessions.documentsRef, sessions.saveDocuments, sessions.suspendAndRollbackSaves])

  return { unsavedAction, resolvingUnsaved, runGuarded, resolveUnsavedAction }
}
