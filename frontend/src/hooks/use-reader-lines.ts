import { useCallback, useRef, type MutableRefObject } from "react"

import type { PersistedDocument } from "@/lib/document-discard-baseline"
import { linesIn, reachesReaderLines, withoutReaderLines } from "@/lib/reader-lines"

/**
 * What the reader has written and saved in each open document, kept as the
 * document without it, for telling whether another program is about to take it
 * out. Held by document, not by path, so it stays with a file that moves.
 */
export function useReaderLines(
  persisted: MutableRefObject<Map<string, PersistedDocument>>, sessionIdForPath: (path: string) => number | undefined,
) {
  const without = useRef(new Map<number, string[]>())

  /** Before what a save wrote is noted as what is on disk. */
  const noteReaderSave = useCallback((path: string) => {
    const session = sessionIdForPath(path)
    const before = persisted.current.get(path)
    if (session !== undefined && before && !without.current.has(session)) without.current.set(session, linesIn(before.content))
  }, [persisted, sessionIdForPath])
  const reachesReader = useCallback((path: string, now: string, next: string) => {
    const known = without.current.get(sessionIdForPath(path) ?? -1)
    return known !== undefined && reachesReaderLines(linesIn(now), known, linesIn(next))
  }, [sessionIdForPath])
  const noteOutside = useCallback((path: string, now: string, next: string) => {
    const session = sessionIdForPath(path) ?? -1
    const known = without.current.get(session)
    if (known) without.current.set(session, withoutReaderLines(linesIn(now), known, linesIn(next)))
  }, [sessionIdForPath])
  const forgetReaderLines = useCallback((path: string) => { without.current.delete(sessionIdForPath(path) ?? -1) }, [sessionIdForPath])
  return { noteReaderSave, reachesReader, noteOutside, forgetReaderLines }
}
