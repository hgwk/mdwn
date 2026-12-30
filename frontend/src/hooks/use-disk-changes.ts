import { type MutableRefObject, useEffect, useRef } from "react"

import { DiskWatchActive, ReadDocument, RefreshWorkspace } from "../../wailsjs/go/main/App"
import { EventsOn } from "../../wailsjs/runtime/runtime"
import { documentText } from "@/editor/file-line-breaks"
import { wouldBreakComposition } from "@/editor/outside-text"
import { END_GONE_MS, type useUnfinishedFiles } from "@/hooks/use-unfinished-files"
import { frontEditor } from "@/lib/front-editor"
import { keepUnchanged } from "@/lib/keep-unchanged"
import type { DocumentSession, WorkspaceSnapshot } from "@/types"

interface DiskChangeSessions {
  documentsRef: MutableRefObject<DocumentSession[]>
  replaceText: (change: (current: DocumentSession[]) => DocumentSession[]) => void
  hasSaveIssue: (path: string) => boolean
  saveStateForPath: (path: string) => string
  isGone: (path: string) => boolean
  clearAbsence: (path: string) => void
  fromDisk: ReturnType<typeof useUnfinishedFiles>["fromDisk"]
  forgetSettled: ReturnType<typeof useUnfinishedFiles>["forgetSettled"]
  settleWithoutListing: () => Promise<void>
  settleWithListing: (snapshot: WorkspaceSnapshot, onMoved: (from: string, to: string) => void) => Promise<void>
}

interface DiskChangeWorkspace {
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot) => void
  runWorkspaceOperation: <T>(operation: () => Promise<T>) => Promise<T>
  onIdentityChange: (path: string, identity?: string) => void
  /** An open document followed its file to another path. */
  onDocumentMoved: (from: string, to: string) => void
}

/** How often the open documents are compared with their files, while the
    folder is not being watched. */
export const DOCUMENT_CHECK_MS = 1500
/** How often the folder is listed again, while the folder is not being
    watched and listing it is quick. */
export const LISTING_CHECK_MS = 4000
/** While the folder is watched, a change is told as it happens; the disk is
    still compared this often, for a change a watch can miss - a file changed
    by another computer on a network volume tells this one nothing. */
export const WATCHED_CHECK_MS = 30_000
/** How often a save is looked at to be done, for a change told during it. */
const AFTER_SAVE_MS = 200
/** How long the folder is left alone after a listing, unless the window comes
    back into focus. A listing holds the lock saves wait on, so the slower it is
    the smaller the share of the time it may take: a tenth of a second after one of 0.1 s, ten
    seconds after one of 1 s, and over an hour after the 21 s a home directory
    was measured to take. Never for good: the app is behind another window while
    an agent works in the folder, and its files have to show there. */
const restAfterListing = (took: number) => took * took / 100
/** A document larger than this is read again only when the window comes back
    into focus: reading it every second and a half would be the app's main work. */
export const LARGE_DOCUMENT_CHARACTERS = 2_000_000

/**
 * Keeps what is on screen in step with the disk, as Obsidian does: a document
 * changed by another program shows the new text, and a file added, renamed or
 * removed in the folder shows in the tree - without the reader asking.
 *
 * The backend watches the open folder and says when something in it changed;
 * the comparison runs then. Where it cannot watch, the comparison runs on a
 * short timer instead, which is what it did before there was a watch.
 *
 * A document is only replaced while it holds nothing of the reader's: no
 * unsaved edit, no save on its way, no save problem being shown. Anything else
 * is left to the save, which already stops at a file that changed under it and
 * asks which version to keep - taking the disk's text there would throw away
 * what the reader wrote.
 *
 * A document whose file moved goes with it, and one whose file is gone says so:
 * see use-gone-documents.
 */
export function useDiskChanges(sessions: DiskChangeSessions, workspace: DiskChangeWorkspace) {
  const latest = useRef({ sessions, workspace })
  latest.current = { sessions, workspace }

  useEffect(() => {
    let checkingDocuments = false
    let listing = false
    let listingRestsUntil = 0
    /** Set while a change told during the rest waits for its end. */
    let listingAfterRest: number | undefined
    let stopped = false
    /** A change told while a comparison was already running, which may have
        read the file before the change landed. */
    let documentsAgain: "told" | "asked" | null = null
    let listingAgain = false
    let documentsCheckedAt = Date.now()
    let listingCheckedAt = Date.now()
    let watchedPath: string | null = null
    let watched = false
    /** Asked once per folder: the backend moves the watch when one is opened. */
    const folderIsWatched = async () => {
      const path = latest.current.workspace.snapshotRef.current?.path ?? null
      if (path !== watchedPath) {
        watchedPath = path
        watched = path !== null && await DiskWatchActive().catch(() => false)
      }
      return watched
    }

    /** Documents a comparison passed over because of a save of the app's own. A
        change told meanwhile is told once: they are looked at when it is done. */
    const passedOver = new Set<string>()
    let afterSave: number | undefined
    const lookAfterSave = (path: string, asked: boolean) => {
      passedOver.add(path)
      afterSave ??= window.setTimeout(() => {
        afterSave = undefined
        const paths = [...passedOver]
        if (paths.every((each) => isSaving(latest.current.sessions, each))) return lookAfterSave(path, asked)
        passedOver.clear()
        void checkDocuments(asked)
      }, AFTER_SAVE_MS)
    }

    const checkDocuments = async (asked: boolean) => {
      if (document.visibilityState === "hidden") return
      if (checkingDocuments) {
        if (documentsAgain !== "asked") documentsAgain = asked ? "asked" : "told"
        return
      }
      checkingDocuments = true
      documentsCheckedAt = Date.now()
      try {
        const { sessions: open, workspace: { onIdentityChange } } = latest.current
        open.forgetSettled(open.documentsRef.current)
        for (const before of open.documentsRef.current) {
          if (stopped) return
          if (isSaving(open, before.path)) lookAfterSave(before.path, asked)
          if (!holdsNothingOfTheReaders(open, before)) continue
          if (!asked && before.content.length > LARGE_DOCUMENT_CHARACTERS) continue
          let disk: Awaited<ReturnType<typeof ReadDocument>>
          try {
            disk = await ReadDocument(before.path)
          } catch {
            // Gone or unreadable: the listing below settles where it went.
            continue
          }
          const now = open.documentsRef.current.find((item) => item.path === before.path)
          // Typed into, saved, or closed while the file was being read.
          if (stopped) return
          if (now !== before || !holdsNothingOfTheReaders(open, now)) {
            if (now) lookAfterSave(now.path, asked)
            continue
          }
          // Taken when the syllable is done; see onComposed.
          const editor = frontEditor()
          if (editor && documentText(editor.state) === now.content && wouldBreakComposition(editor, disk.content)) continue
          // The same text in another file is still a file the next save has to
          // know by its identity, or it would be refused as changed.
          const next = open.fromDisk(now, disk)
          if (!next) {
            // Asked for, or a large document would not be looked at.
            window.setTimeout(() => void checkDocuments(true), END_GONE_MS)
            continue
          }
          open.clearAbsence(now.path)
          if (next === now) continue
          onIdentityChange(now.path, disk.identity)
          open.replaceText((current) => current.map((item) => item === now ? next : item))
        }
      } finally {
        checkingDocuments = false
        if (documentsAgain && !stopped) {
          const again = documentsAgain
          documentsAgain = null
          void checkDocuments(asked || again === "asked")
        }
      }
    }

    const checkListing = async (asked: boolean) => {
      const { workspace: folder } = latest.current
      if (document.visibilityState === "hidden") return
      const rest = asked ? 0 : listingRestsUntil - Date.now()
      if (rest > 0) {
        listingAfterRest ??= window.setTimeout(() => {
          listingAfterRest = undefined
          void checkListing(false)
        }, rest)
        return
      }
      if (listing) {
        listingAgain = true
        return
      }
      const before = folder.snapshotRef.current
      if (!before) return
      listing = true
      listingCheckedAt = Date.now()
      try {
        const next = await folder.runWorkspaceOperation(async () => {
          // From here: waiting in the queue says nothing about the folder.
          const started = performance.now()
          const listed = await RefreshWorkspace()
          listingRestsUntil = Date.now() + restAfterListing(performance.now() - started)
          return listed
        })
        const current = folder.snapshotRef.current
        // Another folder was opened, or the tree was changed by the app itself,
        // while this was listing: what came back describes a moment that is over.
        if (stopped || current !== before || next.path !== current.path) return
        const kept = keepUnchanged(current, next)
        if (kept !== current) folder.setSnapshot(kept)
        // In the queue, so no rename or move of the app's own is halfway.
        await folder.runWorkspaceOperation(async () => {
          const settled = folder.snapshotRef.current
          if (!stopped && settled?.path === next.path) {
            await latest.current.sessions.settleWithListing(settled, latest.current.workspace.onDocumentMoved)
          }
        })
      } catch {
        // The folder itself may be gone, and what is open in it only here.
        if (!stopped && folder.snapshotRef.current === before) await latest.current.sessions.settleWithoutListing()
      } finally {
        listing = false
        if (listingAgain && !stopped) {
          listingAgain = false
          void checkListing(false)
        }
      }
    }

    const onFocus = () => {
      void checkDocuments(true)
      void checkListing(true)
    }
    /** A timer's turn, skipped while the watch is telling changes and the
        last comparison is recent. */
    const onTimer = async (checkedAt: () => number, check: () => Promise<void>) => {
      if (await folderIsWatched() && Date.now() - checkedAt() < WATCHED_CHECK_MS) return
      await check()
    }
    const documents = window.setInterval(
      () => void onTimer(() => documentsCheckedAt, () => checkDocuments(false)), DOCUMENT_CHECK_MS)
    const folder = window.setInterval(
      () => void onTimer(() => listingCheckedAt, () => checkListing(false)), LISTING_CHECK_MS)
    const stopListening = EventsOn("mdwn:disk-changed", () => {
      void checkDocuments(false)
      void checkListing(false)
    })
    /** Once the editor has taken in what was composed. */
    const onComposed = () => window.setTimeout(() => void checkDocuments(false), 50)
    window.addEventListener("focus", onFocus)
    window.addEventListener("compositionend", onComposed)
    return () => {
      stopped = true
      stopListening()
      window.clearInterval(documents)
      window.clearInterval(folder)
      window.clearTimeout(listingAfterRest)
      window.clearTimeout(afterSave)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener("compositionend", onComposed)
    }
  }, [])
}

const isSaving = (sessions: DiskChangeSessions, path: string) => sessions.saveStateForPath(path) === "Saving…"

function holdsNothingOfTheReaders(sessions: DiskChangeSessions, document: DocumentSession): boolean {
  if (sessions.isGone(document.path)) return true
  return !document.dirty && !sessions.hasSaveIssue(document.path) && sessions.saveStateForPath(document.path) === "Saved"
}
