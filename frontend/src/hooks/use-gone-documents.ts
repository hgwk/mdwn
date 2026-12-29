import { useCallback, type MutableRefObject } from "react"

import { ReadDocument } from "../../wailsjs/go/main/App"
import { classifyDocumentSaveFailure, type DocumentSaveIssue } from "@/lib/document-save-issue"
import { workspaceEntries } from "@/lib/workspace-snapshot"
import { versionOnDisk } from "@/hooks/use-unfinished-files"
import type { DocumentSession, WorkspaceEntry, WorkspaceSnapshot } from "@/types"

interface GoneDocumentOptions {
  documentsRef: MutableRefObject<DocumentSession[]>
  issues: MutableRefObject<Map<string, DocumentSaveIssue>>
  dismissedIssues: MutableRefObject<Set<string>>
  replaceDocuments: (change: (current: DocumentSession[]) => DocumentSession[]) => DocumentSession[]
  suspendAndWaitForSaves: (paths: string[]) => Promise<() => void>
  remapSessionPaths: (oldPath: string, newPath: string, isDir: boolean) => void
  refreshSaveState: () => void
  /** A file said to be gone is there again. */
  onReturn: (path: string) => void
}

/** The save problems that mean there is no file at the document's path. */
const isAbsent = (issue: DocumentSaveIssue | undefined) =>
  issue?.kind === "missing" || issue?.kind === "parent-missing" || issue?.kind === "workspace-unavailable"

/**
 * Open documents whose file another program renamed, moved or deleted.
 *
 * A file that moved is known by its identity, which a rename keeps, and its
 * document goes with it. Left at the old path, the next save found nothing
 * there and offered to write the text back, making two documents of one. A file
 * that is gone is said to be gone: the document went on reading "Saved" while
 * the window held the only copy.
 */
export function useGoneDocuments(options: GoneDocumentOptions) {
  const {
    documentsRef, issues, dismissedIssues, replaceDocuments, suspendAndWaitForSaves, remapSessionPaths, refreshSaveState,
    onReturn,
  } = options
  const documentAt = useCallback((path: string) => documentsRef.current.find((item) => item.path === path), [documentsRef])

  /** Whether a document with nothing unsaved in it has no file. One with an
      unsaved edit is a save that failed, and is told as that. */
  const isGone = useCallback(
    (path: string) => isAbsent(issues.current.get(path)) && documentAt(path)?.dirty === false, [documentAt, issues])

  const clearAbsence = useCallback((path: string) => {
    if (!isAbsent(issues.current.get(path))) return
    issues.current.delete(path)
    dismissedIssues.current.delete(path)
    onReturn(path)
    refreshSaveState()
  }, [dismissedIssues, issues, onReturn, refreshSaveState])

  /** Why there is no file at the path, or null when there is one or it cannot
      be told. */
  const absenceAt = useCallback(async (path: string) => {
    try {
      await ReadDocument(path)
      return null
    } catch (cause) {
      const issue = classifyDocumentSaveFailure(path, cause)
      return isAbsent(issue) ? issue : null
    }
  }, [])

  /** Looks again for the files said to be gone, before anything rests on it. */
  const recheckGone = useCallback(async (paths: string[]) => {
    await Promise.all(paths.filter(isGone).map(async (path) => {
      try {
        await ReadDocument(path)
        if (isGone(path)) clearAbsence(path)
      } catch (cause) {
        // The folder may have come back without it, which it can be saved into.
        const issue = classifyDocumentSaveFailure(path, cause)
        if (!isGone(path) || !isAbsent(issue)) return
        issues.current.set(path, issue)
        refreshSaveState()
      }
    }))
  }, [clearAbsence, isGone, issues, refreshSaveState])

  const follow = useCallback(async (path: string, movedTo: string): Promise<boolean> => {
    const resume = await suspendAndWaitForSaves([path])
    try {
      const there = await ReadDocument(movedTo).catch(() => null)
      // Where names ignore case, a file renamed only in case still answers to
      // its old name; it is not in the listing under it.
      const left = await ReadDocument(path).catch(() => null)
      const nothingLeft = left ? left.identity === there?.identity : await absenceAt(path)
      const mine = documentAt(path)
      const issue = issues.current.get(path)
      if (!there || !nothingLeft || !mine || documentAt(movedTo) || (issue && !isAbsent(issue))) return false
      // The text as well as the identity: some file systems give a deleted
      // file's identity to the next one made.
      if (there.identity !== mine.identity || there.version !== versionOnDisk(mine)) return false
      clearAbsence(path)
      remapSessionPaths(path, movedTo, false)
      return true
    } finally {
      resume()
    }
  }, [absenceAt, clearAbsence, documentAt, issues, remapSessionPaths, suspendAndWaitForSaves])

  const sayIfGone = useCallback(async (document: DocumentSession) => {
    const { path, dirty } = document
    if (dirty || issues.current.has(path)) return
    const absence = await absenceAt(path)
    if (!absence || documentAt(path) !== document || issues.current.has(path)) return
    issues.current.set(path, absence)
    refreshSaveState()
  }, [absenceAt, documentAt, issues, refreshSaveState])

  /** For a folder that cannot be listed: it may have gone with all that was in it. */
  const settleWithoutListing = useCallback(async () => {
    for (const document of documentsRef.current) await sayIfGone(document)
  }, [documentsRef, sayIfGone])

  /** Settles every open document against a listing just read from the disk. */
  const settleWithListing = useCallback(async (
    snapshot: WorkspaceSnapshot, onMoved: (from: string, to: string) => void,
  ) => {
    const paths = new Set<string>()
    const pathOf = new Map<string, string>()
    const visit = (entries: WorkspaceEntry[] | undefined) => {
      for (const entry of entries ?? []) {
        paths.add(entry.path)
        if (!entry.isDir && entry.identity) pathOf.set(entry.identity, entry.path)
        visit(entry.children)
      }
    }
    visit(workspaceEntries(snapshot))
    for (const document of documentsRef.current) {
      const { path, identity, dirty } = document
      if (paths.has(path)) {
        // Its file is back: the edit held for it is saved again, and that save
        // asks if the text has changed. Without an edit, the comparison with
        // the disk shows what came back.
        if (dirty && isAbsent(issues.current.get(path))) {
          clearAbsence(path)
          replaceDocuments((current) => [...current])
        }
        continue
      }
      const movedTo = identity ? pathOf.get(identity) : undefined
      if (movedTo && await follow(path, movedTo)) {
        onMoved(path, movedTo)
        continue
      }
      await sayIfGone(document)
    }
  }, [clearAbsence, documentsRef, follow, issues, replaceDocuments, sayIfGone])

  return { isGone, recheckGone, clearAbsence, settleWithListing, settleWithoutListing }
}
