import { useCallback, useEffect, useRef, type MutableRefObject } from "react"

import { classifyDocumentSaveFailure, type DocumentSaveIssue } from "@/lib/document-save-issue"
import type { DocumentSession } from "@/types"

/** Most programs are done with a file sooner, and there is nothing to say. As
    long as an edit may go without a recovery copy. */
const SAID_AFTER_MS = 5000
const TRIED_AGAIN_MS = 1000

interface HeldElsewhereOptions {
  documents: DocumentSession[]
  documentsRef: MutableRefObject<DocumentSession[]>
  issues: MutableRefObject<Map<string, DocumentSaveIssue>>
  forgetTakes: (path: string) => void
}

/**
 * An edit to a document that another program has open for writing. A save puts a
 * new file in its place, and what the program had still to write would go to the
 * one taken away. So the edit waits: autosave tries again, nothing is said until
 * it has taken long, and what the program writes is taken in meanwhile as any
 * change from outside is.
 */
export function useFileHeldElsewhere({ documents, documentsRef, issues, forgetTakes }: HeldElsewhereOptions) {
  /** Since when each has waited, how many saves were stopped, and what the last was told. */
  const waiting = useRef(new Map<string, { since: number, stopped: number, cause: unknown }>())

  useEffect(() => {
    for (const path of waiting.current.keys()) {
      if (!documents.some((document) => document.path === path && document.dirty)) waiting.current.delete(path)
    }
  }, [documents])

  /** Whether a failed save is only to be tried again. */
  const waitsForProgram = useCallback((path: string, cause: unknown): boolean => {
    const { kind } = classifyDocumentSaveFailure(path, cause)
    const said = issues.current.get(path)?.kind === "locked"
    // It wrote something since: that is taken in, or asked about, first.
    if (kind === "conflict" && said) issues.current.delete(path)
    if (kind !== "locked") return false
    // The file is as this window knows it, so it does come to rest.
    forgetTakes(path)
    const { since, stopped } = waiting.current.get(path) ?? { since: Date.now(), stopped: 0 }
    waiting.current.set(path, { since, stopped: stopped + 1, cause })
    // Said once, so one the reader dismissed does not come back.
    return said || Date.now() - since < SAID_AFTER_MS
  }, [forgetTakes, issues])

  /** What to say of a save the reader asked for, which would otherwise not
      happen without a word. */
  const heldBack = useCallback((path: string) => issues.current.has(path) ? undefined : waiting.current.get(path)?.cause, [issues])

  /** Not once only, as when a program is done in a moment: it may take long, and
      the edit is on no disk until then. */
  const isHeldBack = useCallback((path: string) => (waiting.current.get(path)?.stopped ?? 0) > 1, [])
  const saveLanded = useCallback((path: string) => {
    waiting.current.delete(path)
    forgetTakes(path)
  }, [forgetTakes])

  /** Autosave leaves a document with a problem alone; this one ends by itself. */
  const useSavingOnceReleased = (saveOnce: (path: string) => Promise<boolean>) => {
    const anyDirty = documents.some((document) => document.dirty)
    useEffect(() => {
      if (!anyDirty) return
      const timer = window.setInterval(() => {
        for (const { path, dirty } of documentsRef.current) {
          if (dirty && issues.current.get(path)?.kind === "locked") void saveOnce(path)
        }
      }, TRIED_AGAIN_MS)
      return () => window.clearInterval(timer)
    }, [anyDirty, saveOnce])
  }

  return { waitsForProgram, heldBack, isHeldBack, saveLanded, useSavingOnceReleased }
}
