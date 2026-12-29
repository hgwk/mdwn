import { useCallback, useRef, useState, type SetStateAction } from "react"
import { flushSync } from "react-dom"

import { ReaderWentOn } from "@/lib/action-cancelled"
import { readerPausesWithin, whenNoSyllableIsOpen, whenReaderPauses } from "@/lib/reader-typing"
import { awaitTyping, type TypedFor } from "@/lib/unopened-typing"

/** A document asked for and not there yet. */
export interface Opening {
  /** Whether one the reader has chosen is awaited, and keeps its place. */
  behind?: boolean
  /** Brings it to the front, unless the reader has asked for another since. One
      another program opened waits for the reader to pause, and comes if it is
      still open then: the words being typed would go on in it. */
  arrived: (path: string, isOpen?: () => boolean) => void
  /** It could not be read, or opening it has become a question to the reader. */
  ended: () => void
  /** Before telling the reader it could not be read: resolves once they have
      paused, or the words they are typing for it would go on in the one before,
      and with those words handed over. */
  refused: () => Promise<void>
  /** For one that takes away the folder and all that is open in it, which cannot
      wait in a tab: resolves once the reader has paused, and rejects if they
      write on past `until` or something else is opened first. */
  readerPaused: (until: number) => Promise<void>
}
interface Asked { path: string; forReader: boolean; pausing?: boolean; /** Where what is typed meanwhile goes. */ goesTo: string }

const overtaken = () => new ReaderWentOn("something else was opened in MDWN first")
/** One that only takes a tab. */
const inTheBackground: Opening = { behind: true, arrived: () => {}, ended: () => {}, refused: async () => {}, readerPaused: () => Promise.reject(overtaken()) }

/**
 * The document in front, and the one on its way there. The one before stays
 * where it is until the next can be drawn: on a slow drive the reader was left
 * with an empty window for as long as the read took. Whatever is asked for last
 * wins, so one that arrives late takes a tab and no more.
 */
export function useOpeningDocument(typedFor: (path: string) => TypedFor) {
  const [activePath, setPath] = useState<string | null>(null)
  const [opening, setOpening] = useState<Asked | null>(null)
  const latest = useRef<Asked | null>(null)

  const inFront = useRef(activePath)
  inFront.current = activePath

  const setActivePath = useCallback((next: SetStateAction<string | null>) => {
    // A function only follows what is in front: a rename, a tab closed.
    if (typeof next !== "function") {
      latest.current = null
      setOpening(null)
    }
    setPath(next)
  }, [])

  /** `forReader` when it was chosen in the window: what is typed next is for it.
      One that another program opened may come while the reader is writing. */
  const beginOpening = useCallback((path: string, forReader: boolean): Opening => {
    // The reader has chosen one themselves, and it is on its way: what they type
    // next, begun already or not, is for that.
    if (!forReader && latest.current?.forReader) return inTheBackground
    const asked: Asked = { path, forReader, goesTo: path }
    latest.current = asked
    setOpening(asked)
    const noneTyped = forReader ? awaitTyping(path, typedFor(path)) : undefined
    const ended = () => {
      if (latest.current !== asked) return
      latest.current = null
      setOpening(null)
    }
    return {
      arrived: (arrived, isOpen = () => true) => {
        // By path: asked for twice, the first read to end will do.
        if (latest.current?.path !== path) return
        if (inFront.current === arrived) return setActivePath(arrived)
        const waited = latest.current
        waited.pausing = true
        const whenReady = forReader ? whenNoSyllableIsOpen : whenReaderPauses
        whenReady(() => {
          if (latest.current !== waited) return
          if (!isOpen()) return ended()
          waited.goesTo = arrived
          setActivePath(arrived)
        })
      },
      ended: () => {
        noneTyped?.()
        if (!asked.pausing) ended()
      },
      refused: async () => {
        if (latest.current !== asked) return
        await new Promise<void>((resolve) => { whenReaderPauses(resolve) })
        flushSync(ended)
      },
      readerPaused: async (until) => {
        asked.pausing = true
        const paused = await readerPausesWithin(until - Date.now())
        asked.pausing = false
        if (latest.current !== asked) throw overtaken()
        if (paused) return
        ended()
        throw new ReaderWentOn("it was not opened: someone is writing in MDWN; try again in a moment")
      },
    }
  }, [setActivePath, typedFor])

  /** Asked when it has come, which for a copy is when its name is known. */
  const typingGoesTo = useCallback(() => opening?.goesTo ?? "", [opening])

  return {
    activePath, setActivePath, openingPath: opening?.path ?? null, beginOpening,
    typingWaits: opening?.forReader ?? false,
    typingGoesTo,
  }
}
