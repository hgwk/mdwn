import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import {
  ChooseFinderIcon, CreateDocument, CreateFolder, DuplicateDocument, MoveEntry,
  RenameEntry, ReopenWorkspace, ResetFinderIcon, SetFinderLabel,
} from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import { isSameOrDescendant, pathName, remapPath } from "@/lib/remap-path"
import type { RenameResult, WorkspaceSnapshot } from "@/types"

type Sessions = ReturnType<typeof useDocumentSessions>
type RunWorkspaceOperation = <T>(operation: () => Promise<T>) => Promise<T>

interface EntryActionOptions {
  sessions: Sessions
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot | null) => void
  setActivePath: Dispatch<SetStateAction<string | null>>
  setOperationError: Dispatch<SetStateAction<string | null>>
  runWorkspaceOperation: RunWorkspaceOperation
}

const wasDismissed = (cause: unknown) => String(cause).includes("selection cancelled")

/** The pre-flight refusals were the only ones in this app that read like log
    lines - "open documents could not be saved before move", naming nothing -
    beside siblings like "“locked.md” could not be saved, so it was not
    duplicated." The offender is whichever matching document is still dirty
    after the settle attempt. */
function blockedBy(names: string[], action: string): string {
  if (names.length === 0) return `A document could not be saved, so nothing was ${action}.`
  if (names.length === 1) return `“${names[0]}” could not be saved, so it was not ${action}.`
  return `${names.map((name) => `“${name}”`).join(", ")} could not be saved, so nothing was ${action}.`
}

export function useWorkspaceEntryActions(options: EntryActionOptions) {
  const {
    sessions, snapshotRef, setSnapshot, setActivePath, setOperationError, runWorkspaceOperation,
  } = options
  const refreshSnapshot = useCallback(async () => {
    const path = snapshotRef.current?.path
    if (path) setSnapshot(await ReopenWorkspace(path))
  }, [setSnapshot, snapshotRef])
  const applyPathChange = useCallback((result: RenameResult) => {
    setSnapshot(result.workspace)
    sessions.remapSessionPaths(result.oldPath, result.newPath, result.isDir)
    setActivePath((current) => current ? remapPath(current, result.oldPath, result.newPath, result.isDir) : null)
  }, [sessions.remapSessionPaths, setActivePath, setSnapshot])

  const createDocument = useCallback(async (parent: string, name: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const document = await CreateDocument(parent, name)
        await refreshSnapshot()
        sessions.replaceDocuments((current) => [...current, { ...document, dirty: false }])
        setActivePath(document.path)
      })
      setOperationError(null)
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [refreshSnapshot, runWorkspaceOperation, sessions.replaceDocuments, setActivePath, setOperationError])
  const duplicateDocument = useCallback(async (path: string) => {
    try {
      await runWorkspaceOperation(async () => {
        if (!(await sessions.settleMatching((entry) => entry.path === path))) {
          setOperationError(`“${pathName(path)}” could not be saved, so it was not duplicated.`)
          return
        }
        const document = await DuplicateDocument(path)
        await refreshSnapshot()
        sessions.replaceDocuments((current) => [...current, { ...document, dirty: false }])
        setActivePath(document.path)
        setOperationError(null)
      })
    } catch (cause) {
      setOperationError(String(cause))
    }
  }, [refreshSnapshot, runWorkspaceOperation, sessions.replaceDocuments, sessions.settleMatching, setActivePath, setOperationError])
  const renameEntry = useCallback(async (path: string, name: string) => runWorkspaceOperation(async () => {
    let resume = () => {}
    try {
      const matches = (document: { path: string }) => isSameOrDescendant(document.path, path)
      if (!(await sessions.settleMatching(matches))) {
        const blocking = sessions.documentsRef.current.filter(matches).filter((entry) => entry.dirty).map((entry) => pathName(entry.path))
        throw new Error(blockedBy(blocking, "renamed"))
      }
      resume = await sessions.suspendAndWaitForSaves(sessions.documentsRef.current.filter(matches).map((document) => document.path))
      const result = await RenameEntry(path, name)
      applyPathChange(result)
      resume()
      resume = () => {}
      const saved = await sessions.settleMatching((document) => isSameOrDescendant(document.path, result.newPath))
      setOperationError(saved ? null : "The item was renamed, but an edit inside it could not be saved.")
      return result
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    } finally {
      resume()
    }
  }), [applyPathChange, runWorkspaceOperation, sessions.documentsRef, sessions.settleMatching, sessions.suspendAndWaitForSaves, setOperationError])
  const createFolder = useCallback(async (parent: string, name: string) => {
    try {
      await runWorkspaceOperation(async () => setSnapshot(await CreateFolder(parent, name)))
      setOperationError(null)
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const moveEntry = useCallback(async (path: string, targetFolder: string) => runWorkspaceOperation(async () => {
    let resume = () => {}
    try {
      const matches = (document: { path: string }) => isSameOrDescendant(document.path, path)
      if (!(await sessions.settleMatching(matches))) {
        const blocking = sessions.documentsRef.current.filter(matches).filter((entry) => entry.dirty).map((entry) => pathName(entry.path))
        throw new Error(blockedBy(blocking, "moved"))
      }
      resume = await sessions.suspendAndWaitForSaves(sessions.documentsRef.current.filter(matches).map((document) => document.path))
      const result = await MoveEntry(path, targetFolder)
      applyPathChange(result)
      resume()
      resume = () => {}
      const saved = await sessions.settleMatching((document) => isSameOrDescendant(document.path, result.newPath))
      setOperationError(saved ? null : "The item was moved, but an edit inside it could not be saved.")
      return result
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    } finally {
      resume()
    }
  }), [applyPathChange, runWorkspaceOperation, sessions.documentsRef, sessions.settleMatching, sessions.suspendAndWaitForSaves, setOperationError])
  const setFinderLabel = useCallback(async (path: string, label: number) => {
    try {
      await runWorkspaceOperation(async () => setSnapshot(await SetFinderLabel(path, label)))
      setOperationError(null)
    } catch (cause) { setOperationError(String(cause)) }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const chooseFinderIcon = useCallback(async (path: string) => {
    try {
      await runWorkspaceOperation(async () => setSnapshot(await ChooseFinderIcon(path)))
      setOperationError(null)
    } catch (cause) { if (!wasDismissed(cause)) setOperationError(String(cause)) }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const resetFinderIcon = useCallback(async (path: string) => {
    try {
      await runWorkspaceOperation(async () => setSnapshot(await ResetFinderIcon(path)))
      setOperationError(null)
    } catch (cause) { setOperationError(String(cause)) }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])

  return {
    createDocument, duplicateDocument, renameEntry, createFolder, moveEntry,
    setFinderLabel, chooseFinderIcon, resetFinderIcon,
  }
}
