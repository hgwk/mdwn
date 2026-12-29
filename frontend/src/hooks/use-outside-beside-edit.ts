import { useCallback, useRef } from "react"

import { ReadDocument } from "../../wailsjs/go/main/App"
import { documentText } from "@/editor/file-line-breaks"
import { withMergeKnown, wouldBreakComposition } from "@/editor/outside-text"
import type { CurrentCheck, RecoveryOptions } from "@/hooks/use-document-recovery"
import { carriesOn } from "@/lib/carries-on"
import type { useUnfinishedFiles } from "@/hooks/use-unfinished-files"
import type { useReaderLines } from "@/hooks/use-reader-lines"
import { classifyDocumentSaveFailure } from "@/lib/document-save-issue"
import { frontEditor } from "@/lib/front-editor"
import type { DocumentSession } from "@/types"

/** What came of it: "saved" when the file holds the reader's text already;
    "taken" is in the document, which is still to be saved;
    "later" is worth another try; "ask" is for the reader to settle, with the
    file as it was found when it was read. */
export interface Taken { outcome: "saved" | "taken" | "later" | "ask"; disk?: Disk }
type Disk = Awaited<ReturnType<typeof ReadDocument>>

/** A file that changes at every save, or never keeps still, is asked about
    after this many. */
const TAKES_WITHOUT_A_SAVE = 3
/** A file has to read the same twice, this far apart. */
const SETTLES_MS = 400

/**
 * Takes what another program wrote into a document that holds an unsaved edit
 * elsewhere in it, the way it is taken into a saved one: marked, and out of
 * undo's reach. An agent's edit would otherwise raise a question or not by
 * whether the reader had paused for a second before it.
 *
 * Only when nothing has to be guessed: the text the edit began from is known,
 * the changes do not meet, nothing the reader wrote is taken out, and the file
 * is still the same text, with its end as it was and not being written. It writes
 * nothing; the save that follows checks the disk once more, as every save does.
 */
export function useOutsideBesideEdit(options: Pick<RecoveryOptions,
  "documentsRef" | "persisted" | "issues" | "replaceDocuments" | "replaceText" | "onIdentityChange" | "noteReaderSave"> & Pick<ReturnType<typeof useReaderLines>, "reachesReader" | "noteOutside"> & Pick<ReturnType<typeof useUnfinishedFiles>, "wholeOf" | "versionHeld">) {
  const { documentsRef, persisted, issues, replaceDocuments, replaceText, onIdentityChange, noteReaderSave, reachesReader, noteOutside, wholeOf, versionHeld } = options
  const takes = useRef(new Map<string, number>())

  const takeBesideEdit = useCallback(async (pending: DocumentSession, cause: unknown, isCurrent: CurrentCheck): Promise<Taken> => {
    const { path, version } = pending
    const base = persisted.current.get(path)
    const taken = takes.current.get(path) ?? 0
    if (classifyDocumentSaveFailure(path, cause).kind !== "conflict" || issues.current.has(path)) return { outcome: "ask" }
    const disk = await ReadDocument(path)
    if (disk.readOnly || !disk.identity) return { outcome: "ask", disk }
    // Written after all, though the save was told otherwise, or by someone else:
    // there is nothing to choose between.
    if (disk.content === pending.content && pending.identity) {
      if (!isCurrent()) return { outcome: "later" }
      onIdentityChange(path, disk.identity)
      noteReaderSave(path)
      const version = versionHeld(pending, disk)
      persisted.current.set(path, { ...disk, version })
      replaceDocuments((current) => current.map((document) => document.path === path
        ? { ...document, version, identity: disk.identity, dirty: document.content !== disk.content, readOnly: false }
        : document))
      return { outcome: "saved" }
    }
    if (base?.version !== version || taken >= TAKES_WITHOUT_A_SAVE) return { outcome: "ask", disk }
    const asking = whatIsAsked()
    if (asking) return { outcome: asking === "about text" ? "ask" : "later", disk }
    // The same text in a new file. Not where the text stops short or the file was
    // never known: see use-disk-changes, and a document just made.
    if (disk.content === base.content && base.identity && disk.version === base.version) {
      if (!isCurrent()) return { outcome: "later" }
      takes.current.set(path, taken + 1)
      onIdentityChange(path, disk.identity)
      persisted.current.set(path, disk)
      replaceDocuments((current) => current.map((document) => document.path === path ? { ...document, identity: disk.identity } : document))
      return { outcome: "taken" }
    }
    const whole = wholeOf(base) ?? base.content
    if (disk.content === base.content || !carriesOn(whole, disk.content) || reachesReader(path, whole, disk.content)) return { outcome: "ask", disk }
    await new Promise((resolve) => setTimeout(resolve, SETTLES_MS))
    const again = await ReadDocument(path)
    if (again.version !== disk.version || again.identity !== disk.identity) {
      takes.current.set(path, taken + 1)
      return { outcome: "later" }
    }
    const { mergeChanges } = await import("@/lib/merge-changes")
    if (!isCurrent()) return { outcome: "later" }
    const now = documentsRef.current.find((document) => document.path === path)
    if (!now?.dirty || now.version !== version || persisted.current.get(path) !== base || issues.current.has(path)
      || whatIsAsked()) return { outcome: "ask", disk }
    // The reader's text as it is now: they may have typed since the save began.
    const merged = mergeChanges(base.content, now.content, disk.content)
    if (!merged || !("text" in merged)) return { outcome: "ask", disk }
    const editor = frontEditor()
    if (editor && documentText(editor.state) === now.content && wouldBreakComposition(editor, merged.text)) return { outcome: "later" }
    takes.current.set(path, taken + 1)
    onIdentityChange(path, disk.identity)
    noteOutside(path, whole, disk.content)
    persisted.current.set(path, disk)
    withMergeKnown({ mine: now.content, base: base.content, theirs: disk.content, text: merged.text }, () => replaceText((current) => current.map((document) => document === now
      ? { ...document, content: merged.text, version: disk.version, identity: disk.identity, dirty: true }
      : document)))
    return { outcome: "taken" }
  }, [documentsRef, issues, noteOutside, noteReaderSave, onIdentityChange, persisted, reachesReader, replaceDocuments, replaceText, versionHeld, wholeOf])

  const forgetTakes = useCallback((path: string) => { takes.current.delete(path) }, [])
  /** For a file that was gone and is back: what came back is the reader's to see. */
  const askNextTime = useCallback((path: string) => { takes.current.set(path, TAKES_WITHOUT_A_SAVE) }, [])
  return { takeBesideEdit, forgetTakes, askNextTime }
}

/** A question or a comparison is about the texts as they were when it came up. */
function whatIsAsked(): "about text" | "something else" | null {
  if (document.querySelector('.mdwn-comparison, [role="alertdialog"]')) return "about text"
  return document.querySelector('[role="dialog"]') ? "something else" : null
}
