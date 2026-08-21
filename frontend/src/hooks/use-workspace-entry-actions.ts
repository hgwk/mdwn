import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import {
  ChooseFinderIcon, CreateDocument, CreateFolder, DuplicateDocument, MoveEntry, SetFolderIcon,
  RenameEntry, ResetFinderIcon, SetFinderLabel,
} from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import { requireApplied } from "@/lib/applied-outcome"
import { requireEntryIdentity } from "@/lib/entry-identity"
import { isPickerSelectionCancelled } from "@/lib/native-error-contract"
import type { ReportOperationFailure } from "@/lib/operation-failure"
import {
  isSameOrDescendant, pathName, pathSegments, relativePathSegments, remapPath,
} from "@/lib/remap-path"
import { findWorkspaceEntry, workspaceEntries } from "@/lib/workspace-snapshot"
import type { EntryMutationResult, RenameResult, WorkspaceSnapshot } from "@/types"

type Sessions = ReturnType<typeof useDocumentSessions>
type RunWorkspaceOperation = <T>(operation: () => Promise<T>) => Promise<T>

function combineWarnings(...warnings: (string | null | undefined)[]): string | null {
  const distinct = [...new Set(warnings.map((warning) => warning?.trim()).filter(Boolean) as string[])]
  return distinct.length ? distinct.join(" ") : null
}

interface EntryActionOptions {
  sessions: Sessions
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot | null) => void
  setActivePath: Dispatch<SetStateAction<string | null>>
  setOperationError: ReportOperationFailure
  runWorkspaceOperation: RunWorkspaceOperation
}

/** Use only as much workspace-relative ancestry as duplicate basenames need.
    A blocker and the item being changed are often different objects, so the
    second clause names the requested operation rather than saying "it" moved. */
function blockedBy(paths: string[], workspacePath: string | undefined, action: "move" | "rename"): string {
  if (paths.length === 0) return `A document could not be saved, so the requested ${action} did not happen.`
  const parts = paths.map((path) => (
    (workspacePath ? relativePathSegments(workspacePath, path) : null) ?? pathSegments(path)
  ))
  const labels = parts.map((segments, index) => {
    let depth = 1
    while (depth < segments.length) {
      const suffix = segments.slice(-depth).join("/")
      const duplicate = parts.some((other, otherIndex) => (
        otherIndex !== index && other.slice(-depth).join("/") === suffix
      ))
      if (!duplicate) break
      depth += 1
    }
    return segments.slice(-depth).join("/")
  })
  return `${labels.map((label) => `“${label}”`).join(", ")} could not be saved, so the requested ${action} did not happen.`
}

export function useWorkspaceEntryActions(options: EntryActionOptions) {
  const {
    sessions, snapshotRef, setSnapshot, setActivePath, setOperationError, runWorkspaceOperation,
  } = options
  const applyPathChange = useCallback((result: RenameResult) => {
    setSnapshot(result.workspace)
    sessions.remapSessionPaths(result.oldPath, result.newPath, result.isDir)
    setActivePath((current) => current ? remapPath(current, result.oldPath, result.newPath, result.isDir) : null)
  }, [sessions.remapSessionPaths, setActivePath, setSnapshot])

  const createDocument = useCallback(async (parent: string, name: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const result = requireApplied(await CreateDocument(parent, name), "Document creation")
        setSnapshot(result.workspace)
        sessions.replaceDocuments((current) => [...current, { ...result.document, dirty: false }])
        setActivePath(result.document.path)
        setOperationError(result.warning ?? null, [result.document.path], {
          retryWorkspace: Boolean(result.warning),
        })
      })
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [runWorkspaceOperation, sessions.replaceDocuments, setActivePath, setOperationError, setSnapshot])
  const duplicateDocument = useCallback(async (path: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const snapshot = snapshotRef.current
        const entry = snapshot
          ? findWorkspaceEntry(workspaceEntries(snapshot), path)
          : null
        const identity = requireEntryIdentity(entry?.identity, "Document duplication")
        if (!(await sessions.settleMatching((entry) => entry.path === path))) {
          setOperationError(`“${pathName(path)}” could not be saved, so it was not duplicated.`, [path])
          return
        }
        const result = requireApplied(
          await DuplicateDocument(path, identity), "Document duplication",
        )
        setSnapshot(result.workspace)
        sessions.replaceDocuments((current) => [...current, { ...result.document, dirty: false }])
        setActivePath(result.document.path)
        setOperationError(result.warning ?? null, [result.document.path], {
          retryWorkspace: Boolean(result.warning),
        })
      })
    } catch (cause) {
      setOperationError(String(cause))
    }
  }, [runWorkspaceOperation, sessions.replaceDocuments, sessions.settleMatching, setActivePath, setOperationError, setSnapshot])
  const renameEntry = useCallback(async (path: string, name: string, expectedIdentity: string) => runWorkspaceOperation(async () => {
    let resume = () => {}
    let relatedPaths: string[] = []
    let appliedWarning: string | undefined
    try {
      const identity = requireEntryIdentity(expectedIdentity, "Rename")
      const matches = (document: { path: string }) => isSameOrDescendant(document.path, path)
      if (!(await sessions.settleMatching(matches))) {
        const blocking = sessions.documentsRef.current.filter(matches).filter((entry) => entry.dirty).map((entry) => entry.path)
        relatedPaths = blocking
        throw new Error(blockedBy(blocking, snapshotRef.current?.path, "rename"))
      }
      resume = await sessions.suspendAndWaitForSaves(sessions.documentsRef.current.filter(matches).map((document) => document.path))
      const result = requireApplied(await RenameEntry(path, name, identity), "Rename")
      appliedWarning = result.warning
      applyPathChange(result)
      relatedPaths = sessions.documentsRef.current
        .filter((document) => isSameOrDescendant(document.path, result.newPath))
        .map((document) => document.path)
      resume()
      resume = () => {}
      const saved = await sessions.settleMatching((document) => isSameOrDescendant(document.path, result.newPath))
      const blocking = sessions.documentsRef.current
        .filter((document) => isSameOrDescendant(document.path, result.newPath) && document.dirty)
        .map((document) => document.path)
      const warning = combineWarnings(
        result.warning,
        saved ? null : "The item was renamed, but an edit inside it could not be saved.",
      )
      setOperationError(warning, blocking.length ? blocking : relatedPaths, {
        retryWorkspace: Boolean(result.warning),
      })
      return result
    } catch (cause) {
      setOperationError(combineWarnings(appliedWarning, String(cause)), relatedPaths, {
        retryWorkspace: Boolean(appliedWarning),
      })
      throw cause
    } finally {
      resume()
    }
  }), [applyPathChange, runWorkspaceOperation, sessions.documentsRef, sessions.settleMatching, sessions.suspendAndWaitForSaves, setOperationError])
  const createFolder = useCallback(async (parent: string, name: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const result = requireApplied(await CreateFolder(parent, name), "Folder creation")
        setSnapshot(result.workspace)
        setOperationError(result.warning ?? null, [result.path], {
          retryWorkspace: Boolean(result.warning),
        })
      })
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const moveEntry = useCallback(async (
    path: string, targetFolder: string, expectedIdentity: string, expectedTargetIdentity: string,
  ) => runWorkspaceOperation(async () => {
    let resume = () => {}
    let relatedPaths: string[] = []
    let appliedWarning: string | undefined
    try {
      const identity = requireEntryIdentity(expectedIdentity, "Move")
      const targetIdentity = requireEntryIdentity(expectedTargetIdentity, "Move target")
      const matches = (document: { path: string }) => isSameOrDescendant(document.path, path)
      if (!(await sessions.settleMatching(matches))) {
        const blocking = sessions.documentsRef.current.filter(matches).filter((entry) => entry.dirty).map((entry) => entry.path)
        relatedPaths = blocking
        throw new Error(blockedBy(blocking, snapshotRef.current?.path, "move"))
      }
      resume = await sessions.suspendAndWaitForSaves(sessions.documentsRef.current.filter(matches).map((document) => document.path))
      const result = requireApplied(
        await MoveEntry(path, targetFolder, identity, targetIdentity), "Move",
      )
      appliedWarning = result.warning
      applyPathChange(result)
      relatedPaths = sessions.documentsRef.current
        .filter((document) => isSameOrDescendant(document.path, result.newPath))
        .map((document) => document.path)
      resume()
      resume = () => {}
      const saved = await sessions.settleMatching((document) => isSameOrDescendant(document.path, result.newPath))
      const blocking = sessions.documentsRef.current
        .filter((document) => isSameOrDescendant(document.path, result.newPath) && document.dirty)
        .map((document) => document.path)
      const warning = combineWarnings(
        result.warning,
        saved ? null : "The item was moved, but an edit inside it could not be saved.",
      )
      setOperationError(warning, blocking.length ? blocking : relatedPaths, {
        retryWorkspace: Boolean(result.warning),
      })
      return result
    } catch (cause) {
      setOperationError(combineWarnings(appliedWarning, String(cause)), relatedPaths, {
        retryWorkspace: Boolean(appliedWarning),
      })
      throw cause
    } finally {
      resume()
    }
  }), [applyPathChange, runWorkspaceOperation, sessions.documentsRef, sessions.settleMatching, sessions.suspendAndWaitForSaves, setOperationError])
  const setFinderLabel = useCallback(async (path: string, label: number, expectedIdentity: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const identity = requireEntryIdentity(expectedIdentity, "Label change")
        const outcome: EntryMutationResult = requireApplied(
          await SetFinderLabel(path, label, identity), "Label change",
        )
        setSnapshot(outcome.workspace)
        setOperationError(outcome.warning ?? null, [outcome.path], {
          retryWorkspace: Boolean(outcome.warning),
        })
      })
    } catch (cause) { setOperationError(String(cause)) }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const chooseFinderIcon = useCallback(async (path: string, expectedIdentity: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const identity = requireEntryIdentity(expectedIdentity, "Finder icon change")
        const outcome: EntryMutationResult = requireApplied(
          await ChooseFinderIcon(path, identity), "Finder icon change",
        )
        setSnapshot(outcome.workspace)
        setOperationError(outcome.warning ?? null, [outcome.path], {
          retryWorkspace: Boolean(outcome.warning),
        })
      })
    } catch (cause) { if (!isPickerSelectionCancelled(cause)) setOperationError(String(cause)) }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const setFolderIcon = useCallback(async (path: string, icon: string, expectedIdentity: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const identity = requireEntryIdentity(expectedIdentity, "icon change")
        const outcome: EntryMutationResult = requireApplied(
          await SetFolderIcon(path, icon, identity), "icon change",
        )
        setSnapshot(outcome.workspace)
        setOperationError(outcome.warning ?? null, [outcome.path], {
          retryWorkspace: Boolean(outcome.warning),
        })
      })
    } catch (cause) {
      setOperationError(String(cause))
      throw cause
    }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const resetFinderIcon = useCallback(async (path: string, expectedIdentity: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const identity = requireEntryIdentity(expectedIdentity, "Finder icon reset")
        const outcome: EntryMutationResult = requireApplied(
          await ResetFinderIcon(path, identity), "Finder icon reset",
        )
        setSnapshot(outcome.workspace)
        setOperationError(outcome.warning ?? null, [outcome.path], {
          retryWorkspace: Boolean(outcome.warning),
        })
      })
    } catch (cause) { setOperationError(String(cause)) }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])

  return {
    createDocument, duplicateDocument, renameEntry, createFolder, moveEntry,
    setFinderLabel, chooseFinderIcon, setFolderIcon, resetFinderIcon,
  }
}
