import { useCallback, useEffect, useRef, useState } from "react"

import { ReadDocument, RecoveryCopies, RecoveryOriginal, RemoveRecoveryCopy } from "../../wailsjs/go/main/App"
import type { recovery } from "../../wailsjs/go/models"
import type { ComparedPair } from "@/editor/create-comparison"
import type { useRecoveryCopies } from "@/hooks/use-recovery-copies"
import type { useWorkspace } from "@/hooks/use-workspace"
import { shortenName } from "@/lib/display-name"
import { editorPositionOf, rememberEditorPosition } from "@/lib/editor-position"
import { displayErrorMessage } from "@/lib/go-error-message"
import { pathName, relativePathSegments } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "activePath" | "documentsRef" | "snapshotRef" | "isGone" | "removeDocuments" | "replaceDocuments" | "replaceText" | "updateDocument" | "rememberEditBase" | "sessionIdForPath"
  | "activateDocument" | "openRecentFolder" | "runWorkspaceOperation">

/** How long the disk is given to answer before a copy is offered without it. */
const ORIGINAL_MS = 3000
const unknown: recovery.Original = { content: "", readable: false, missing: false }

const originalOf = (id: string) => Promise.race([
  RecoveryOriginal(id).catch(() => unknown),
  new Promise<recovery.Original>((resolve) => { window.setTimeout(() => resolve(unknown), ORIGINAL_MS) }),
])

/**
 * The edits an earlier run could not save before it ended, offered one at a
 * time: to compare with the disk, to put back in the document, or to discard.
 *
 * Nothing is written to a document here. Restoring makes the text an unsaved
 * edit of the version it began from, so a file changed since is met by the
 * save's own question about which to keep.
 */
export function useRecoveredEdits(workspace: Workspace, copies: Pick<ReturnType<typeof useRecoveryCopies>, "adopt">) {
  const latest = useRef(workspace)
  latest.current = workspace
  const [waiting, setWaiting] = useState<recovery.Copy[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [original, setOriginal] = useState<recovery.Original | null>(null)
  const started = useRef(false)
  const first = waiting[0]

  useEffect(() => {
    if (started.current) return
    started.current = true
    const load = async () => {
      const listing = await RecoveryCopies()
      const told: string[] = []
      if (listing.damaged) {
        told.push(t(listing.damaged > 1
          ? "{count} recovery copies are damaged and cannot be restored. What is left of them is in {folder}."
          : "A recovery copy is damaged and cannot be restored. What is left of it is in {folder}.", { count: listing.damaged, folder: listing.folder }))
      }
      if (listing.unreadable) {
        told.push(t(listing.unreadable > 1
          ? "{count} recovery copies in {folder} could not be read. MDWN will try again the next time it opens."
          : "A recovery copy in {folder} could not be read. MDWN will try again the next time it opens.", { count: listing.unreadable, folder: listing.folder }))
      }
      if (told.length) setNotice(told.join(" "))
      for (const copy of listing.copies) {
        void originalOf(copy.id).then((disk) => {
          // Saved after all, and the run ended before its copy was removed.
          if (disk.readable && disk.content === copy.content) return RemoveRecoveryCopy(copy.id).catch(() => {})
          setWaiting((current) => [...current, copy])
        })
      }
    }
    load().catch((cause) => setNotice(t("MDWN could not look for recovery copies: {why}.", { why: displayErrorMessage(cause) })))
  }, [])

  // Of the document in front, or in its place: neither once another one is.
  const { activePath } = workspace
  useEffect(() => setOriginal(null), [activePath])

  const answered = useCallback((id: string) => {
    setWaiting((current) => current.filter((copy) => copy.id !== id))
    setRefusal(null)
    setOriginal(null)
  }, [])

  const answer = useCallback(async (action: (copy: recovery.Copy) => Promise<void>) => {
    if (!first || busy) return
    setBusy(true)
    setRefusal(null)
    try {
      await action(first)
    } catch (cause) {
      setRefusal(displayErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }, [busy, first])

  const restore = useCallback(() => answer(async (copy) => {
    const { path } = copy
    const inItsFolder = () => latest.current.snapshotRef.current?.path === copy.workspace
    const open = () => latest.current.documentsRef.current.find((document) => document.path === path)
    // One whose file is gone is in the window alone, edited or not.
    const isHeldHere = () => open()?.dirty || latest.current.isGone(path)
    const editedSince = () => setRefusal(t("The open document holds text that is not on disk. Save or close it, then restore."))
    if (!inItsFolder()) {
      await latest.current.openRecentFolder(copy.workspace)
      if (!inItsFolder()) {
        setRefusal(t("The folder “{name}” was not opened. Compare shows the text, to copy from.", { name: shortenName(pathName(copy.workspace)) }))
        return
      }
    }
    // In the queue: a folder opened meanwhile would take the edit, and its copy, with it unasked.
    await latest.current.runWorkspaceOperation(async () => {
      if (isHeldHere()) return editedSince()
      const disk = await ReadDocument(path).catch(() => null)
      if (!inItsFolder()) return
      if (isHeldHere()) return editedSince()
      const { removeDocuments, replaceDocuments, replaceText, updateDocument, rememberEditBase, sessionIdForPath, activateDocument } = latest.current
      // Opened as it is on disk first: that is what discarding the edit goes back to.
      // With nothing on disk that is the text the edit began from or, where that is
      // not known, the edit: an empty one emptied the file it was written again in.
      // The edit is no version of the file, or it would pass for what it began from.
      const base = {
        path, name: pathName(path), content: copy.base ?? copy.content, readOnly: false,
        version: copy.base === undefined ? "" : copy.version, identity: copy.identity, ...disk, dirty: false,
      }
      // In place of one already open, and not into it: that editor would take the
      // reader's own text for a change made outside, and mark it as one.
      const index = latest.current.documentsRef.current.findIndex((item) => item.path === path)
      const before = sessionIdForPath(path)
      const place = before === undefined ? undefined : editorPositionOf(before)
      removeDocuments((item) => item.path === path)
      replaceDocuments((current) => index < 0 ? [...current, base] : [...current.slice(0, index), base, ...current.slice(index)])
      const session = sessionIdForPath(path)
      // Before the text is shown, which is when its editor asks where it was.
      if (session !== undefined && place) rememberEditorPosition(session, place)
      updateDocument(path, copy.content)
      // The version the edit began from, whatever is there now. Said of the edit
      // and not of the text just read, which is not what it began from.
      replaceText((current) => current.map((item) => item.path === path
        ? { ...item, version: copy.version, identity: copy.identity, dirty: item.dirty || !disk }
        : item))
      if (copy.base !== undefined) rememberEditBase({ path, content: copy.base, version: copy.version, identity: copy.identity })
      if (session !== undefined) copies.adopt(session, copy.id, copy.workspace)
      activateDocument(path)
      answered(copy.id)
    })
  }), [answer, answered, copies.adopt])

  const discard = useCallback(() => answer(async (copy) => {
    await RemoveRecoveryCopy(copy.id)
    answered(copy.id)
  }), [answer, answered])

  const compare = useCallback(() => answer(async (copy) => { setOriginal(await originalOf(copy.id)) }), [answer])

  const relative = first && relativePathSegments(first.workspace, first.path)?.join("/")
  const comparison: ComparedPair | null = first && original ? {
    left: {
      label: original.readable ? t("On disk now") : original.missing ? t("No longer on disk") : t("On disk now (cannot be read)"),
      content: original.content, path: first.path,
    },
    right: { label: t("Recovered edit"), content: first.content, path: first.path, otherVersion: true },
  } : null
  return {
    offer: first ? {
      id: first.id, label: relative || pathName(first.path), folder: pathName(first.workspace),
      savedAt: first.savedAt, total: waiting.length, refusal, busy,
    } : null,
    comparison,
    notice, dismissNotice: () => setNotice(null),
    compare, stopComparing: () => setOriginal(null), restore, discard,
    /** Put off: the copies stay where they are and are offered again next time. */
    later: () => { setWaiting([]); setRefusal(null); setOriginal(null) },
  }
}
