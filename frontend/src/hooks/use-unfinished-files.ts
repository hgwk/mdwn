import { useCallback, useRef } from "react"

import type { ReadDocument } from "../../wailsjs/go/main/App"
import type { useReaderLines } from "@/hooks/use-reader-lines"
import { endGone } from "@/lib/carries-on"
import type { DocumentSession } from "@/types"

type Disk = Awaited<ReturnType<typeof ReadDocument>>

/** How long a file whose end is gone has to stay as it is before it is shown:
    a program may be halfway through writing it. */
export const END_GONE_MS = 1000
/** Before the version of a text that stops within a line, or whose end is gone
    with something the reader wrote in it. The next save is
    refused by it, and asks: what the program has still to write would go to a
    file that save had replaced, and no wait is long enough to be sure of it. */
const UNFINISHED = "unfinished:"

export const isUnfinished = ({ version }: Pick<DocumentSession, "version">) => version.startsWith(UNFINISHED)
/** The version as the backend knows it. */
export const versionOnDisk = ({ version }: Pick<DocumentSession, "version">) => version.replace(UNFINISHED, "")

/**
 * Tells a file that is still being written from one that was changed, for a
 * document with nothing unsaved in it.
 *
 * A program can write in pieces, resting between them. Each piece goes on from
 * the one before and looks whole beside it, so they are held against the text as
 * it was before the first, which is kept for as long as its end has not come back.
 */
export function useUnfinishedFiles(
  sessionIdForPath: (path: string) => number | undefined,
  { reachesReader, noteOutside }: Pick<ReturnType<typeof useReaderLines>, "reachesReader" | "noteOutside">,
) {
  const wholes = useRef(new Map<number, string>())
  /** Files whose end has just been found gone, by path, from which version, and since when. */
  const endsGone = useRef(new Map<string, { from: string; version: string; since: number }>())

  /** The text a document had before its file was begun again, if it was. */
  const wholeOf = useCallback((document: Pick<DocumentSession, "path" | "version">) =>
    isUnfinished(document) ? wholes.current.get(sessionIdForPath(document.path) ?? -1) : undefined, [sessionIdForPath])
  /** The document as the file now has it: the same one if that is what it holds,
      or null to look again in a while. */
  const fromDisk = useCallback((now: DocumentSession, disk: Disk): DocumentSession | null => {
    const { path } = now
    if (disk.version === versionOnDisk(now) && disk.identity === now.identity) {
      endsGone.current.delete(path)
      return now
    }
    const known = wholeOf(now)
    const whole = known ?? now.content
    const gone = endGone(whole, disk.content)
    // Kept as it was for now. An edit made meanwhile is one to the whole text,
    // and its save finds the file changed.
    if (gone && known === undefined) {
      const seen = endsGone.current.get(path)
      const same = seen?.from === now.version && seen.version === disk.version
      if (!same) endsGone.current.set(path, { from: now.version, version: disk.version, since: Date.now() })
      if (!same || Date.now() - seen.since < END_GONE_MS) return null
    }
    endsGone.current.delete(path)
    const unsure = gone && (known !== undefined || gone === "within a line" || reachesReader(path, whole, disk.content))
    const session = sessionIdForPath(path)
    if (session !== undefined) {
      if (unsure) wholes.current.set(session, whole)
      else wholes.current.delete(session)
    }
    // Which lines are the reader's is known of the whole text, not of a piece.
    if (!unsure) noteOutside(path, whole, disk.content)
    return { ...now, ...disk, version: unsure ? UNFINISHED + disk.version : disk.version, dirty: false }
  }, [noteOutside, reachesReader, sessionIdForPath, wholeOf])
  /** The version of a file found to hold the reader's text already: still marked
      while what it had before is not all back. */
  const versionHeld = useCallback((document: DocumentSession, disk: Disk) => {
    const whole = wholeOf(document)
    return isUnfinished(document) && (whole === undefined || endGone(whole, disk.content)) ? UNFINISHED + disk.version : disk.version
  }, [wholeOf])
  /** Lets go of what is no longer needed: a save or an answer has settled it. */
  const forgetSettled = useCallback((documents: readonly DocumentSession[]) => {
    const unfinished = new Set(documents.filter(isUnfinished).map(({ path }) => sessionIdForPath(path)))
    for (const session of wholes.current.keys()) if (!unfinished.has(session)) wholes.current.delete(session)
  }, [sessionIdForPath])
  return { wholeOf, versionHeld, fromDisk, forgetSettled }
}
