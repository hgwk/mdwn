import { useEffect, useRef, type MutableRefObject } from "react"

import type { DocumentSession } from "@/types"

interface AutosaveSessions {
  documents: DocumentSession[]
  documentsRef: MutableRefObject<DocumentSession[]>
  hasSaveIssue: (path: string) => boolean
  saveOnce: (path: string) => Promise<boolean>
}

/** After a pause in the typing. */
const PAUSE_MS = 800
/** Without one: what has been on no disk for longer is a lot to lose. */
const LONGEST_MS = 5000

export function useDocumentAutosave(sessions: AutosaveSessions) {
  /** Since when there has been something to save, or since it was last tried. */
  const waitingSince = useRef<number | null>(null)
  useEffect(() => {
    if (!sessions.documents.some((document) => document.dirty)) {
      waitingSince.current = null
      return
    }
    // Again until it is saved or said why not: a save can be held back while the
    // file is looked for elsewhere, and nothing else would come back to the edit.
    const save = () => {
      waitingSince.current = Date.now()
      for (const document of sessions.documentsRef.current) {
        if (document.dirty && !sessions.hasSaveIssue(document.path)) void sessions.saveOnce(document.path)
      }
    }
    waitingSince.current ??= Date.now()
    if (Date.now() - waitingSince.current >= LONGEST_MS) save()
    const timer = window.setInterval(save, PAUSE_MS)
    return () => window.clearInterval(timer)
  }, [sessions.documents, sessions.documentsRef, sessions.hasSaveIssue, sessions.saveOnce])
}
