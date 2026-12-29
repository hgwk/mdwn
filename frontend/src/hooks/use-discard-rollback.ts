import { useCallback, type MutableRefObject } from "react"

import { SaveDocument } from "../../wailsjs/go/main/App"
import { captureDiscardBaselines, noteLocalWrite, remapDiscardBaselines, type DiscardBaseline, type LocalWrites, type PathRemap, type PersistedDocument } from "@/lib/document-discard-baseline"
import type { Wait } from "@/hooks/use-waiting-question"
import { ActionCancelled } from "@/lib/action-cancelled"
import { discardRefusedMessage } from "@/lib/guarded-save-message"
import { pathName } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"

interface DiscardRollbackOptions {
  documentsRef: MutableRefObject<DocumentSession[]>
  persisted: MutableRefObject<Map<string, PersistedDocument>>
  localWrites: MutableRefObject<Map<string, LocalWrites>>
  sessionIds: MutableRefObject<Map<string, number>>
  pathRemaps: MutableRefObject<PathRemap[]>
  replaceDocuments: (change: (current: DocumentSession[]) => DocumentSession[]) => DocumentSession[]
  invalidatePaths: (paths: Iterable<string>) => void
  suspendAndWaitForSaves: (paths: string[], givenUp?: Promise<void>) => Promise<() => void>
  recordSaveFailure: (path: string, cause: unknown, isCurrent: () => boolean) => Promise<void>
}

/** Discarding: the files as they were when the reader was asked, put back over
    whatever an autosave wrote while the question was on screen. */
export function useDiscardRollback(options: DiscardRollbackOptions) {
  const {
    documentsRef, persisted, localWrites, sessionIds, pathRemaps, replaceDocuments,
    invalidatePaths, suspendAndWaitForSaves, recordSaveFailure,
  } = options
  const capturePersisted = useCallback((paths: string[]) => captureDiscardBaselines(
    paths, persisted.current, localWrites.current, sessionIds.current, pathRemaps.current.length,
  ), [localWrites, pathRemaps, persisted, sessionIds])
  const suspendAndRollbackSaves = useCallback(async (baseline: (DiscardBaseline | undefined)[], wait?: Wait) => {
    const currentBaseline = remapDiscardBaselines(baseline, pathRemaps.current)
    const paths = currentBaseline.flatMap((document) => document ? [document.path] : [])
    // These three refusals are the reader's sentences, not notes to whoever
    // maintains this: both surfaces that show a discard failure render
    // displayErrorMessage(cause). See lib/guarded-save-message.
    if (paths.length !== baseline.length) throw new Error(discardRefusedMessage("no-baseline"))
    const sessionsMatch = () => (currentBaseline as DiscardBaseline[]).every(
      (document) => sessionIds.current.get(document.path) === document.sessionId,
    )
    const replaced = () => new Error(discardRefusedMessage("replaced", pathName(paths[0] ?? "")))
    if (!sessionsMatch()) throw replaced()
    const resume = await suspendAndWaitForSaves(paths, wait?.untilCalledOff)
    // The reader stopped waiting for those saves, and keeps the edit.
    if (wait?.calledOff()) {
      resume()
      throw new ActionCancelled("action cancelled")
    }
    // Checked again after the await: the session can be replaced while the saves
    // are settling.
    if (!sessionsMatch()) {
      resume()
      throw replaced()
    }
    let rollbackPath = paths[0] ?? "discard"
    try {
      for (const original of currentBaseline as DiscardBaseline[]) {
        rollbackPath = original.path
        const current = persisted.current.get(original.path)
        const written = localWrites.current.get(original.path)
        if (!current || !written || written.count === original.localWrites) continue
        // Changed since by another program: not what MDWN wrote, nor its to take back.
        if (current.version !== written.version) continue
        if (current.content === original.content) continue
        wait?.begin()
        const restored = await SaveDocument(original.path, original.content, current.version, current.identity ?? "")
        persisted.current.set(original.path, { ...original, version: restored.version, identity: restored.identity })
        noteLocalWrite(localWrites.current, original.path, restored.version)
        replaceDocuments((documents) => documents.map((document) => document.path === original.path
          ? { ...document, version: restored.version, identity: restored.identity,
              dirty: document.content !== original.content }
          : document))
      }
      invalidatePaths(paths)
      return resume
    } catch (cause) {
      await recordSaveFailure(
        rollbackPath,
        cause,
        () => documentsRef.current.some((document) => document.path === rollbackPath),
      )
      resume()
      throw cause
    }
  }, [documentsRef, invalidatePaths, localWrites, pathRemaps, persisted, recordSaveFailure, replaceDocuments, sessionIds, suspendAndWaitForSaves])
  return { capturePersisted, suspendAndRollbackSaves }
}
