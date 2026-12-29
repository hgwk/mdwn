import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { ReadDocument } from "../../wailsjs/go/main/App"
import type { useWorkspace } from "@/hooks/use-workspace"
import { editorPositionOf, rememberEditorPosition } from "@/lib/editor-position"
import { displayErrorMessage } from "@/lib/go-error-message"
import { documentsIn } from "@/lib/quick-open"
import { keepUnopened, withSentence } from "@/lib/unopened-typing"
import { typedForIn } from "@/lib/workspace-snapshot"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "snapshot" | "snapshotRef" | "documentsRef" | "activationEpoch" | "replaceDocuments" | "sessionIdForPath"
  | "beginOpening" | "closeDocuments" | "reportActionError">

interface ClosedTab { path: string; index: number; session: number | undefined }

/** How many closed tabs can be brought back. */
const closedLimit = 50

/** Closing a tab, and undoing that: the last one closed comes back first, in
    the slot it had and at the place it was left, its text read from disk. */
export function useClosedTabs(workspace: Workspace) {
  const latest = useRef(workspace)
  latest.current = workspace
  const closed = useRef<ClosedTab[]>([])
  // One at a time, so tabs asked for in quick succession land in their slots
  // in the order they were asked for, not the order their reads finish.
  const queue = useRef(Promise.resolve())

  useEffect(() => { closed.current = [] }, [workspace.activationEpoch])

  const listed = useMemo(
    () => new Set(documentsIn(workspace.snapshot?.tree ?? []).map((item) => item.path)), [workspace.snapshot])
  const [canReopen, setCanReopen] = useState(false)
  const settle = useRef(() => {})
  settle.current = () => setCanReopen(closed.current.some(({ path }) => listed.has(path)
    && !workspace.documentsRef.current.some((document) => document.path === path)))
  useEffect(() => settle.current())

  const close = useCallback(async (...paths: string[]) => {
    const { documentsRef, sessionIdForPath, activationEpoch, closeDocuments } = latest.current
    // Each in the slot it has once those closed before it are gone, which is the
    // slot it goes back to when they come back last first.
    const closing = documentsRef.current.filter(({ path }) => paths.includes(path)).map(({ path }, before) => ({
      path, index: documentsRef.current.findIndex((document) => document.path === path) - before, session: sessionIdForPath(path),
    }))
    await closeDocuments(paths)
    // Still open where the reader kept a document that could not be saved.
    if (latest.current.activationEpoch !== activationEpoch) return
    const gone = closing.filter(({ path }) => !documentsRef.current.some((document) => document.path === path))
    if (!gone.length) return
    closed.current = [...closed.current, ...gone].slice(-closedLimit)
    settle.current()
  }, [])

  const reopenLast = useCallback(async () => {
    const { snapshot, documentsRef, activationEpoch } = latest.current
    const listed = new Set(documentsIn(snapshot?.tree ?? []).map((item) => item.path))
    const isOpen = (path: string) => documentsRef.current.some((document) => document.path === path)
    let tab = closed.current.pop()
    while (tab && (isOpen(tab.path) || !listed.has(tab.path))) tab = closed.current.pop()
    if (!tab) return
    const { path, index, session } = tab
    const opening = latest.current.beginOpening(path, true)
    try {
      const document = await ReadDocument(path)
      const { replaceDocuments, sessionIdForPath } = latest.current
      if (latest.current.activationEpoch !== activationEpoch || latest.current.snapshotRef.current?.path !== snapshot?.path) return
      if (!isOpen(path)) {
        replaceDocuments((current) => [...current.slice(0, index), { ...document, dirty: false }, ...current.slice(index)])
        // A new tab has a new session, so the place is carried over to it.
        const place = session === undefined ? undefined : editorPositionOf(session)
        const reopened = sessionIdForPath(path)
        if (place && reopened !== undefined) rememberEditorPosition(reopened, place)
      }
      opening.arrived(path, () => isOpen(path))
    } catch (cause) {
      await opening.refused()
      const typed = await keepUnopened(path, typedForIn(snapshot, path))
      if (latest.current.activationEpoch === activationEpoch) latest.current.reportActionError(withSentence(displayErrorMessage(cause), typed), [path])
    } finally {
      opening.ended()
    }
  }, [])

  const reopen = useCallback(() => (queue.current = queue.current.then(reopenLast)), [reopenLast])
  return { close, reopen, canReopen }
}
