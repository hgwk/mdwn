import { useEffect, type MutableRefObject } from "react"

import type { DocumentSession } from "@/types"

interface AutosaveSessions {
  documents: DocumentSession[]
  documentsRef: MutableRefObject<DocumentSession[]>
  hasSaveIssue: (path: string) => boolean
  saveOnce: (path: string) => Promise<boolean>
}

export function useDocumentAutosave(sessions: AutosaveSessions) {
  useEffect(() => {
    if (!sessions.documents.some((document) => document.dirty)) return
    const timer = window.setTimeout(() => {
      for (const document of sessions.documentsRef.current) {
        if (document.dirty && !sessions.hasSaveIssue(document.path)) void sessions.saveOnce(document.path)
      }
    }, 800)
    return () => window.clearTimeout(timer)
  }, [sessions.documents, sessions.documentsRef, sessions.hasSaveIssue, sessions.saveOnce])
}
