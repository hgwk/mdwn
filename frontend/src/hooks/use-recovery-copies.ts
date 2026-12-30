import { useCallback, useEffect, useRef, useState } from "react"

import { KeepRecoveryCopy, RemoveRecoveryCopy } from "../../wailsjs/go/main/App"
import type { useWorkspace } from "@/hooks/use-workspace"
import { shortenName } from "@/lib/display-name"
import { displayErrorMessage } from "@/lib/go-error-message"
import { t } from "@/lib/i18n"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "documents" | "documentsRef" | "saveIssues" | "hasSaveIssue" | "isHeldBack" | "isGone" | "editBase" | "sessionIdForPath" | "snapshotRef">

interface Held {
  /** The copy on disk, once there is one. */
  id: string | null
  kept: { path: string; content: string } | null
  workspace: string
  /** The version whose text is kept beside the copy, which is sent once. */
  basedOn?: string
  tried: boolean
  failed: boolean
  timer?: number
  /** What the timer is to keep. Another document's change must not put it off. */
  waiting?: { path: string; content: string }
  due?: number
}

/** A pause in the typing this long is when a copy is brought up to date. */
const SETTLED_MS = 1000
/** Someone who does not pause still gets one this often. */
const LONGEST_MS = 5000
/** An edit on no disk for longer gets one, whatever holds its save up: a drive
    that does not answer never says so. Someone who never pauses is saved every
    five seconds, and is not to have a copy for it. */
const UNSAVED_MS = 6000

/**
 * A copy, outside the reader's folders, of each edit whose save was stopped -
 * a conflict, a read-only file, a disk that is full, a program that keeps the
 * file open - or that has been on no disk for some seconds. The window held the only copy of those, and a crash took it.
 * A document that saves never gets one, and
 * one whose file is gone does with no edit in it: the window holds that alone too.
 *
 * Kept per open document rather than per path, so it follows a rename and two
 * documents of one name have one each. It goes when the document has nothing
 * unsaved and a file, or is no longer open, which it only is once the reader has answered
 * for the edit. Quitting is settled by the backend, in QuitApplication.
 */
export function useRecoveryCopies(workspace: Workspace) {
  const latest = useRef(workspace)
  latest.current = workspace
  const held = useRef(new Map<number, Held>())
  // One at a time, so a copy cannot be removed before the write making it ends.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  /** Since when each document has been unsaved, and since which version. */
  const unsavedSince = useRef(new Map<number, { version: string; since: number }>())
  const [failure, setFailure] = useState<string | null>(null)
  /** The text each copy holds, by open document. */
  const [kept, setKept] = useState<ReadonlyMap<number, string>>(new Map())

  const settleFailure = useCallback(() => {
    if (![...held.current.values()].some((entry) => entry.failed)) setFailure(null)
  }, [])

  const write = useCallback(async (session: number, entry: Held) => {
    const { documentsRef, editBase, isGone, sessionIdForPath } = latest.current
    const document = documentsRef.current.find((item) => sessionIdForPath(item.path) === session)
    if (held.current.get(session) !== entry || !document || !(document.dirty || isGone(document.path))) return
    const { path, name, content, version, identity } = document
    const base = !document.dirty || entry.basedOn === version ? undefined : editBase(path)
    entry.tried = true
    try {
      entry.id = await KeepRecoveryCopy(entry.id ?? "", {
        path, workspace: entry.workspace, content, version, identity: identity ?? "", ...(base === undefined ? {} : { base }),
      })
      if (base !== undefined) entry.basedOn = version
      entry.kept = { path, content }
      setKept((current) => new Map(current).set(session, content))
      entry.failed = false
      settleFailure()
    } catch (cause) {
      // Told once. The edit is still in the window, and the next change to it
      // tries again.
      if (entry.failed || held.current.get(session) !== entry) return
      entry.failed = true
      setFailure(t("MDWN could not keep a recovery copy of “{name}”: {why}. The edit is still held in this window; keep it open until the document is saved.",
        { name: shortenName(name), why: displayErrorMessage(cause) }))
    }
  }, [settleFailure])

  const reconcile = useCallback(() => {
    const { documentsRef, hasSaveIssue, isHeldBack, isGone, sessionIdForPath, snapshotRef } = latest.current
    const now = Date.now()
    const before = unsavedSince.current
    unsavedSince.current = new Map()
    for (const { path, version, dirty } of documentsRef.current) {
      const session = sessionIdForPath(path)
      if (session === undefined || !dirty) continue
      const known = before.get(session)
      unsavedSince.current.set(session, known?.version === version ? known : { version, since: now })
    }
    const unsaved = new Set<number>()
    for (const { path, content, dirty } of documentsRef.current) {
      const session = sessionIdForPath(path)
      if (!(dirty || isGone(path)) || session === undefined) continue
      let entry = held.current.get(session)
      if (!entry) {
        const root = snapshotRef.current?.path
        if (!root || !(hasSaveIssue(path) || isHeldBack(path) || now - (unsavedSince.current.get(session)?.since ?? now) >= UNSAVED_MS)) continue
        entry = { id: null, kept: null, workspace: root, tried: false, failed: false }
        held.current.set(session, entry)
      }
      unsaved.add(session)
      if (entry.waiting?.content === content && entry.waiting.path === path) continue
      window.clearTimeout(entry.timer)
      entry.waiting = undefined
      if (entry.kept?.content === content && entry.kept.path === path) {
        entry.due = undefined
        continue
      }
      const current = entry
      current.waiting = { path, content }
      current.due ??= now + LONGEST_MS
      current.timer = window.setTimeout(() => {
        current.due = undefined
        current.waiting = undefined
        queue.current = queue.current.then(() => write(session, current))
        // A file can be away for a moment, as while a branch is switched.
      }, current.tried || !dirty ? Math.min(SETTLED_MS, Math.max(0, current.due - now)) : 0)
    }
    for (const [session, entry] of held.current) {
      if (unsaved.has(session)) continue
      window.clearTimeout(entry.timer)
      held.current.delete(session)
      setKept((current) => new Map([...current].filter(([other]) => other !== session)))
      // One that cannot be removed holds what is on disk by now, or what the
      // reader threw away: the next launch drops the first and asks of the second.
      queue.current = queue.current.then(() => entry.id ? RemoveRecoveryCopy(entry.id) : undefined).catch(() => {})
    }
    settleFailure()
  }, [settleFailure, write])

  useEffect(reconcile, [reconcile, workspace.documents, workspace.saveIssues])

  const anyDirty = workspace.documents.some((document) => document.dirty)
  useEffect(() => {
    if (!anyDirty) return
    const timer = window.setInterval(reconcile, SETTLED_MS)
    return () => window.clearInterval(timer)
  }, [anyDirty, reconcile])

  /** A copy from an earlier run whose text is now in this open document. */
  const adopt = useCallback((session: number, id: string, root: string) => {
    held.current.set(session, { id, kept: null, workspace: root, tried: false, failed: false })
    reconcile()
  }, [reconcile])

  /** Every edit that is not saved, and whether a copy holds it as it is. */
  const unsaved = workspace.documents.filter(({ dirty }) => dirty).map(({ path, name, content }) => ({
    name, kept: kept.get(workspace.sessionIdForPath(path) ?? -1) === content,
  }))

  return { unsaved, failure, dismissFailure: useCallback(() => setFailure(null), []), adopt }
}
