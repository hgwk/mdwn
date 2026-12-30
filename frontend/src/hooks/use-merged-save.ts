import { useCallback } from "react"

import { SaveDocument } from "../../wailsjs/go/main/App"
import { keepMergedState } from "@/editor/kept-state"
import type { CurrentCheck, RecoveryOptions } from "@/hooks/use-document-recovery"
import { noteLocalWrite } from "@/lib/document-discard-baseline"
import { classifyDocumentSaveFailure, type DocumentSaveIssue } from "@/lib/document-save-issue"
import type { MergedChanges } from "@/lib/merge-changes"
import { t } from "@/lib/i18n"

interface MergedSaveOptions extends RecoveryOptions {
  beginIssueAction: (path: string) => boolean
  finishIssueAction: (path: string) => void
  clearIssue: (path: string) => void
  publishIssue: (issue: DocumentSaveIssue) => void
  recordSaveFailure: (path: string, cause: unknown, isCurrent: CurrentCheck) => Promise<void>
}

/** Writes both changes over the version on disk they were made from. Until
    that has landed the document keeps the reader's own text, so a disk that
    changed once more is met with the same edit and asked about again. */
export function useMergedSave(options: MergedSaveOptions) {
  const {
    documentsRef, persisted, localWrites, issues, replaceText, enqueueSave, refreshSaveState, sessionIdForPath, noteReaderSave,
    onIdentityChange, beginIssueAction, finishIssueAction, clearIssue, publishIssue, recordSaveFailure,
  } = options
  return useCallback(async (issue: DocumentSaveIssue, mine: string, merged: MergedChanges) => {
    const { path } = issue
    const sessionId = sessionIdForPath(path)
    const stands = () => issues.current.get(path) === issue && sessionIdForPath(path) === sessionId
      && documentsRef.current.find((document) => document.path === path)?.content === mine
    if (!sessionId || !stands() || !beginIssueAction(path)) return
    try {
      await enqueueSave(path, async (isCurrent) => {
        if (!isCurrent() || !stands()) return false
        try {
          const saved = await SaveDocument(path, merged.text, issue.diskVersion ?? "", issue.diskIdentity ?? "")
          if (!isCurrent()) return false
          onIdentityChange(path, saved.identity)
          noteReaderSave(path)
          // Typed into meanwhile, the document stays an edit of the version it
          // began from, and its own save asks about what was just written.
          if (stands()) {
            keepMergedState(sessionId, mine, merged)
            replaceText((current) => current.map((document) => document.path === path
              ? { ...document, content: merged.text, version: saved.version, identity: saved.identity, dirty: false, readOnly: false }
              : document))
          }
          persisted.current.set(path, { path, content: merged.text, version: saved.version, identity: saved.identity })
          noteLocalWrite(localWrites.current, path, saved.version)
          clearIssue(path)
          return true
        } catch (cause) {
          if (!isCurrent()) return false
          // Another program has the file open: both changes are what waits to be
          // saved, so what the reader chose is not asked again.
          if (classifyDocumentSaveFailure(path, cause).kind === "locked" && stands()) {
            keepMergedState(sessionId, mine, merged)
            replaceText((current) => current.map((document) => document.path === path
              ? { ...document, content: merged.text, version: issue.diskVersion!, identity: issue.diskIdentity, dirty: true }
              : document))
          }
          await recordSaveFailure(path, cause, isCurrent)
          const next = issues.current.get(path)
          if (next?.kind === "conflict") publishIssue({ ...next, detail: t("The file changed again before both could be kept.") })
          return false
        }
      })
    } finally {
      finishIssueAction(path)
      refreshSaveState()
    }
  }, [beginIssueAction, clearIssue, documentsRef, enqueueSave, finishIssueAction, issues, localWrites, noteReaderSave, onIdentityChange, persisted, publishIssue, recordSaveFailure, refreshSaveState, replaceText, sessionIdForPath])
}
