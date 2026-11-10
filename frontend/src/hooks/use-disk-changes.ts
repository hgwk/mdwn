import { type MutableRefObject, useEffect, useRef } from "react"

import { ReadDocument, RefreshWorkspace } from "../../wailsjs/go/main/App"
import type { DocumentSession, WorkspaceSnapshot } from "@/types"

interface DiskChangeSessions {
  documentsRef: MutableRefObject<DocumentSession[]>
  replaceDocuments: (change: (current: DocumentSession[]) => DocumentSession[]) => DocumentSession[]
  hasSaveIssue: (path: string) => boolean
  saveStateForPath: (path: string) => string
}

interface DiskChangeWorkspace {
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>
  setSnapshot: (next: WorkspaceSnapshot) => void
  runWorkspaceOperation: <T>(operation: () => Promise<T>) => Promise<T>
  onIdentityChange: (path: string, identity?: string) => void
}

/** How often the open documents are compared with their files. */
export const DOCUMENT_CHECK_MS = 1500
/** How often the folder is listed again, while listing it stays quick. */
export const LISTING_CHECK_MS = 4000
/** A listing slower than this is left to the window coming back into focus:
    measured on a home directory, a scan took 21 seconds. */
const QUICK_LISTING_MS = 400
/** A document larger than this is read again only when the window comes back
    into focus: reading it every second and a half would be the app's main work. */
const LARGE_DOCUMENT_CHARACTERS = 2_000_000

/**
 * Keeps what is on screen in step with the disk, as Obsidian does: a document
 * changed by another program shows the new text, and a file added, renamed or
 * removed in the folder shows in the tree - without the reader asking.
 *
 * A document is only replaced while it holds nothing of the reader's: no
 * unsaved edit, no save on its way, no save problem being shown. Anything else
 * is left to the save, which already stops at a file that changed under it and
 * asks which version to keep - taking the disk's text there would throw away
 * what the reader wrote.
 */
export function useDiskChanges(sessions: DiskChangeSessions, workspace: DiskChangeWorkspace) {
  const latest = useRef({ sessions, workspace })
  latest.current = { sessions, workspace }

  useEffect(() => {
    let checkingDocuments = false
    let listing = false
    let listingIsQuick = true
    let stopped = false

    const checkDocuments = async (asked: boolean) => {
      if (checkingDocuments || document.visibilityState === "hidden") return
      checkingDocuments = true
      try {
        const { sessions: open, workspace: { onIdentityChange } } = latest.current
        for (const before of open.documentsRef.current) {
          if (stopped) return
          if (!holdsNothingOfTheReaders(open, before)) continue
          if (!asked && before.content.length > LARGE_DOCUMENT_CHARACTERS) continue
          let disk: Awaited<ReturnType<typeof ReadDocument>>
          try {
            disk = await ReadDocument(before.path)
          } catch {
            // Gone or unreadable: the save, and the tree below, say so.
            continue
          }
          const now = open.documentsRef.current.find((item) => item.path === before.path)
          // Typed into, saved, or closed while the file was being read.
          if (stopped || now !== before || !holdsNothingOfTheReaders(open, now)) continue
          if (disk.version === now.version) continue
          onIdentityChange(now.path, disk.identity)
          open.replaceDocuments((current) => current.map((item) => item === now ? { ...item, ...disk, dirty: false } : item))
        }
      } finally {
        checkingDocuments = false
      }
    }

    const checkListing = async (asked: boolean) => {
      const { workspace: folder } = latest.current
      if (listing || (!asked && !listingIsQuick) || document.visibilityState === "hidden") return
      const before = folder.snapshotRef.current
      if (!before) return
      listing = true
      try {
        const started = performance.now()
        const next = await folder.runWorkspaceOperation(() => RefreshWorkspace())
        listingIsQuick = performance.now() - started < QUICK_LISTING_MS
        const current = folder.snapshotRef.current
        // Another folder was opened, or the tree was changed by the app itself,
        // while this was listing: what came back describes a moment that is over.
        if (stopped || current !== before || next.path !== current.path) return
        if (JSON.stringify(next) !== JSON.stringify(current)) folder.setSnapshot(next)
      } catch {
        // The folder itself is gone; the next thing the reader does says so.
      } finally {
        listing = false
      }
    }

    const onFocus = () => {
      void checkDocuments(true)
      void checkListing(true)
    }
    const documents = window.setInterval(() => void checkDocuments(false), DOCUMENT_CHECK_MS)
    const folder = window.setInterval(() => void checkListing(false), LISTING_CHECK_MS)
    window.addEventListener("focus", onFocus)
    return () => {
      stopped = true
      window.clearInterval(documents)
      window.clearInterval(folder)
      window.removeEventListener("focus", onFocus)
    }
  }, [])
}

function holdsNothingOfTheReaders(sessions: DiskChangeSessions, document: DocumentSession): boolean {
  return !document.dirty && !sessions.hasSaveIssue(document.path) && sessions.saveStateForPath(document.path) === "Saved"
}
