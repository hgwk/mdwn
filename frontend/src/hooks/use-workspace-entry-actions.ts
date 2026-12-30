import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react"

import {
  CreateDocument, CreateFolder, DuplicateDocument, MoveEntry, SetFolderIcon,
  RenameEntry, ResetFinderIcon, SetFinderLabel,
} from "../../wailsjs/go/main/App"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import { requireApplied } from "@/lib/applied-outcome"
import { requireEntryIdentity } from "@/lib/entry-identity"
import type { ReportOperationFailure } from "@/lib/operation-failure"
import {
  isSameOrDescendant, pathName, pathSegments, relativePathSegments, remapPath,
} from "@/lib/remap-path"
import { isStaleWorkspaceListingError } from "@/lib/native-error-contract"
import { findWorkspaceEntry, workspaceEntries } from "@/lib/workspace-snapshot"
import type { EntryMutationResult, RenameResult, WorkspaceSnapshot } from "@/types"
import { documentFileName, folderOfPath, refuseOpenName } from "@/lib/refuse-open-name"
import type { Opening } from "@/hooks/use-opening-document"
import { displayErrorMessage } from "@/lib/go-error-message"
import { actionBlockedMessage } from "@/lib/guarded-save-message"
import { t } from "@/lib/i18n"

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
  beginOpening: (path: string, forReader: boolean) => Opening
  setOperationError: ReportOperationFailure
  runWorkspaceOperation: RunWorkspaceOperation
}

/** Use only as much workspace-relative ancestry as duplicate basenames need.
    A blocker and the item being changed are often different objects, which is why
    the sentence names them - see lib/guarded-save-message, which is also where
    the restatement this used to make is written down. */
function blockedBy(paths: string[], workspacePath: string | undefined, action: "move" | "rename"): string {
  if (paths.length === 0) return actionBlockedMessage(action, [])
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
  return actionBlockedMessage(action, labels)
}

export function useWorkspaceEntryActions(options: EntryActionOptions) {
  const {
    sessions, snapshotRef, setSnapshot, setActivePath, beginOpening, setOperationError, runWorkspaceOperation,
  } = options
  const applyPathChange = useCallback((result: RenameResult) => {
    setSnapshot(result.workspace)
    sessions.remapSessionPaths(result.oldPath, result.newPath, result.isDir)
    setActivePath((current) => current ? remapPath(current, result.oldPath, result.newPath, result.isDir) : null)
  }, [sessions.remapSessionPaths, setActivePath, setSnapshot])

  // A refusal here is left to the dialog that asked for it, which shows it beside
  // its field and announces it. Reporting it on the alert strip as well said one
  // refusal twice and left it standing above the editor after the dialog was
  // cancelled. Move keeps its report: a move can start from a drag, and a drag has
  // no dialog to speak for it.
  const createDocument = useCallback(async (parent: string, name: string) => {
    return runWorkspaceOperation(async () => {
      refuseOpenName(sessions.documentsRef.current, parent, documentFileName(name))
      const result = requireApplied(await CreateDocument(parent, name), t("Document creation"))
      setSnapshot(result.workspace)
      sessions.replaceDocuments((current) => [...current, { ...result.document, dirty: false }])
      setActivePath(result.document.path)
      setOperationError(result.warning ?? null, [result.document.path], {
        retryWorkspace: Boolean(result.warning),
      })
      return result.document.path
    })
  }, [runWorkspaceOperation, sessions.documentsRef, sessions.replaceDocuments, setActivePath, setOperationError, setSnapshot])
  const duplicateDocument = useCallback(async (path: string) => {
    // Typed on, once it has been asked for, is for the copy.
    const opening = beginOpening(path, true)
    try {
      await runWorkspaceOperation(async () => {
        const snapshot = snapshotRef.current
        const entry = snapshot
          ? findWorkspaceEntry(workspaceEntries(snapshot), path)
          : null
        const identity = requireEntryIdentity(entry?.identity, t("Document duplication"))
        if (!(await sessions.settleMatching((entry) => entry.path === path))) {
          setOperationError(actionBlockedMessage("duplicate", []), [path])
          return
        }
        const result = requireApplied(
          await DuplicateDocument(path, identity), t("Document duplication"),
        )
        setSnapshot(result.workspace)
        // Open already when its file had gone and the copy was given its name: the
        // file is back, as when another program makes it again.
        sessions.replaceDocuments((current) => current.some(({ path }) => path === result.document.path)
          ? current
          : [...current, { ...result.document, dirty: false }])
        opening.arrived(result.document.path)
        setOperationError(result.warning ?? null, [result.document.path], {
          retryWorkspace: Boolean(result.warning),
        })
      })
    } catch (cause) {
      // "no longer in this workspace" means the listing is older than the
      // folder, and a fresh one is the only thing that fixes what the reader is
      // looking at. Every operation that can hear it offers the same recovery.
      setOperationError(displayErrorMessage(cause), [path], {
        retryWorkspace: isStaleWorkspaceListingError(cause),
      })
    } finally {
      opening.ended()
    }
  }, [runWorkspaceOperation, sessions.replaceDocuments, sessions.settleMatching, beginOpening, setOperationError, setSnapshot])
  const renameEntry = useCallback(async (path: string, name: string, expectedIdentity: string) => runWorkspaceOperation(async () => {
    let resume = () => {}
    let relatedPaths: string[] = []
    let appliedWarning: string | undefined
    try {
      const identity = requireEntryIdentity(expectedIdentity, t("Rename"))
      const isDir = Boolean(snapshotRef.current && findWorkspaceEntry(workspaceEntries(snapshotRef.current), path)?.isDir)
      refuseOpenName(sessions.documentsRef.current, folderOfPath(path), isDir ? name : documentFileName(name, /\.[^.]*$/.exec(path)?.[0]), path)
      const matches = (document: { path: string }) => isSameOrDescendant(document.path, path)
      if (!(await sessions.settleMatching(matches))) {
        const blocking = sessions.documentsRef.current.filter(matches).filter((entry) => entry.dirty).map((entry) => entry.path)
        relatedPaths = blocking
        throw new Error(blockedBy(blocking, snapshotRef.current?.path, "rename"))
      }
      resume = await sessions.suspendAndWaitForSaves(sessions.documentsRef.current.filter(matches).map((document) => document.path))
      const result = requireApplied(await RenameEntry(path, name, identity), t("Rename"))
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
        saved ? null : t("The item was renamed, but an edit inside it could not be saved."),
      )
      setOperationError(warning, blocking.length ? blocking : relatedPaths, {
        retryWorkspace: Boolean(result.warning),
      })
      return result
    } catch (cause) {
      setOperationError(combineWarnings(appliedWarning, displayErrorMessage(cause)), relatedPaths, {
        retryWorkspace: Boolean(appliedWarning) || isStaleWorkspaceListingError(cause),
      })
      throw cause
    } finally {
      resume()
    }
  }), [applyPathChange, runWorkspaceOperation, sessions.documentsRef, sessions.settleMatching, sessions.suspendAndWaitForSaves, setOperationError])
  const createFolder = useCallback(async (parent: string, name: string) => {
    await runWorkspaceOperation(async () => {
      const result = requireApplied(await CreateFolder(parent, name), t("Folder creation"))
      setSnapshot(result.workspace)
      setOperationError(result.warning ?? null, [result.path], {
        retryWorkspace: Boolean(result.warning),
      })
    })
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  // A move has two doors, and the exemption that keeps its refusals on the strip
  // was written for one of them: a drag has no dialog to speak for it. Asked for
  // through the Move dialog the refusal was shown beside its field, announced,
  // and put on the strip as well - and measured in the running app, moving
  // "outer/middle" onto a root that already held a "middle" left "middle"
  // already exists standing above the editor after the dialog had gone. That is
  // the harm the rule above exists to prevent, so the caller says which door it
  // came through rather than the rule covering both.
  const moveEntry = useCallback(async (
    path: string, targetFolder: string, expectedIdentity: string, expectedTargetIdentity: string,
    refusalShownByADialog = false,
  ) => runWorkspaceOperation(async () => {
    let resume = () => {}
    let relatedPaths: string[] = []
    let appliedWarning: string | undefined
    try {
      const identity = requireEntryIdentity(expectedIdentity, t("Move"))
      const targetIdentity = requireEntryIdentity(expectedTargetIdentity, t("Move target"))
      refuseOpenName(sessions.documentsRef.current, targetFolder, pathName(path), path)
      const matches = (document: { path: string }) => isSameOrDescendant(document.path, path)
      if (!(await sessions.settleMatching(matches))) {
        const blocking = sessions.documentsRef.current.filter(matches).filter((entry) => entry.dirty).map((entry) => entry.path)
        relatedPaths = blocking
        throw new Error(blockedBy(blocking, snapshotRef.current?.path, "move"))
      }
      resume = await sessions.suspendAndWaitForSaves(sessions.documentsRef.current.filter(matches).map((document) => document.path))
      const result = requireApplied(
        await MoveEntry(path, targetFolder, identity, targetIdentity), t("Move"),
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
        saved ? null : t("The item was moved, but an edit inside it could not be saved."),
      )
      setOperationError(warning, blocking.length ? blocking : relatedPaths, {
        retryWorkspace: Boolean(result.warning),
      })
      return result
    } catch (cause) {
      // Unless the move had already gone through: that is not a refusal the
      // dialog is showing, and the dialog closes on success, so nobody else
      // would say it.
      if (appliedWarning !== undefined || !refusalShownByADialog) {
        setOperationError(combineWarnings(appliedWarning, displayErrorMessage(cause)), relatedPaths, {
          retryWorkspace: Boolean(appliedWarning) || isStaleWorkspaceListingError(cause),
        })
      }
      throw cause
    } finally {
      resume()
    }
  }), [applyPathChange, runWorkspaceOperation, sessions.documentsRef, sessions.settleMatching, sessions.suspendAndWaitForSaves, setOperationError])
  const setFinderLabel = useCallback(async (path: string, label: number, expectedIdentity: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const identity = requireEntryIdentity(expectedIdentity, t("Label change"))
        const outcome: EntryMutationResult = requireApplied(
          await SetFinderLabel(path, label, identity), t("Label change"),
        )
        setSnapshot(outcome.workspace)
        setOperationError(outcome.warning ?? null, [outcome.path], {
          retryWorkspace: Boolean(outcome.warning),
        })
      })
    } catch (cause) {
      setOperationError(displayErrorMessage(cause), [path], {
        retryWorkspace: isStaleWorkspaceListingError(cause),
      })
    }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const setFolderIcon = useCallback(async (path: string, icon: string, expectedIdentity: string) => {
    await runWorkspaceOperation(async () => {
      const identity = requireEntryIdentity(expectedIdentity, t("icon change"))
      const outcome: EntryMutationResult = requireApplied(
        await SetFolderIcon(path, icon, identity), t("icon change"),
      )
      setSnapshot(outcome.workspace)
      setOperationError(outcome.warning ?? null, [outcome.path], {
        retryWorkspace: Boolean(outcome.warning),
      })
    })
  }, [runWorkspaceOperation, setOperationError, setSnapshot])
  const resetFinderIcon = useCallback(async (path: string, expectedIdentity: string) => {
    try {
      await runWorkspaceOperation(async () => {
        const identity = requireEntryIdentity(expectedIdentity, t("Finder icon reset"))
        const outcome: EntryMutationResult = requireApplied(
          await ResetFinderIcon(path, identity), t("Finder icon reset"),
        )
        setSnapshot(outcome.workspace)
        setOperationError(outcome.warning ?? null, [outcome.path], {
          retryWorkspace: Boolean(outcome.warning),
        })
      })
    } catch (cause) {
      setOperationError(displayErrorMessage(cause), [path], {
        retryWorkspace: isStaleWorkspaceListingError(cause),
      })
    }
  }, [runWorkspaceOperation, setOperationError, setSnapshot])

  return {
    createDocument, duplicateDocument, renameEntry, createFolder, moveEntry,
    setFinderLabel, setFolderIcon, resetFinderIcon,
  }
}
