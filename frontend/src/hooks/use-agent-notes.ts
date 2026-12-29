import { useCallback, useState } from "react"

/** What a program said beside a document it opened, and who it said it is. */
export interface AgentNote { text: string; from: string }

/**
 * The notes the mdwn command left on open documents, by the session each is.
 *
 * Kept here and nowhere else: not in the document, and not for another run. One
 * is gone when it is dismissed, when its tab closes, and when another takes its
 * place.
 */
export function useAgentNotes(session: number | undefined) {
  const [notes, setNotes] = useState<ReadonlyMap<number, AgentNote>>(new Map())
  const keep = useCallback((on: number, note: AgentNote) => setNotes((current) => new Map(current).set(on, note)), [])
  const dismiss = () => setNotes((current) => new Map([...current].filter(([on]) => on !== session)))
  return { note: session === undefined ? undefined : notes.get(session), keep, dismiss }
}
