import { useCallback, useRef, useState } from "react"

import type { UnsavedAction } from "@/hooks/use-unsaved-guard"
import { ActionCancelled } from "@/lib/action-cancelled"

/** What was asked for and has had no answer from the disk. "can be called off"
    until the disk has been asked to do it, and "under way" from then on. */
export type Waiting = "can be called off" | "under way"

type Action = Pick<UnsavedAction, "title" | "description">

export interface Wait {
  /** Called just before what cannot be taken back; throws once called off. */
  begin: () => void
  calledOff: () => boolean
  /** Settles once called off, and never otherwise. */
  untilCalledOff: Promise<void>
}

/** A disk may be slow, and a drive that has gone away never says so. */
export const PATIENCE_MS = 5000

/**
 * Work the window is locked for, with a way out of it. A drive that does not
 * answer would otherwise keep the window locked with nothing to press: after a
 * while it is said that MDWN is waiting, and the reader can stop waiting as long
 * as nothing has been asked for that would happen anyway.
 */
export function useWaitingQuestion() {
  const [waiting, setWaiting] = useState<{ action: Action; state: Waiting } | null>(null)
  const callOff = useRef<(() => void) | null>(null)

  const waitFor = useCallback(<T,>(action: Action, work: (wait: Wait) => Promise<T>, onWaiting?: () => void, onEnd?: () => void): Promise<T> => {
    let state: Waiting | "called off" = "can be called off"
    let shown = false
    let timer: number | undefined
    let tellCalledOff = () => {}
    const untilCalledOff = new Promise<void>((resolve) => { tellCalledOff = resolve })
    return new Promise<T>((resolve, reject) => {
      // At once and not a moment after: the next action may be in line behind it.
      const end = () => {
        if (state === "called off") return
        window.clearTimeout(timer)
        callOff.current = null
        setWaiting(null)
        onEnd?.()
      }
      timer = window.setTimeout(() => {
        shown = true
        if (state !== "called off") setWaiting({ action, state })
        callOff.current = () => {
          if (state !== "can be called off") return
          end()
          state = "called off"
          tellCalledOff()
          reject(new ActionCancelled("action cancelled"))
        }
        onWaiting?.()
      }, PATIENCE_MS)
      work({
        begin: () => {
          if (state === "called off") throw new ActionCancelled("action cancelled")
          state = "under way"
          if (shown) setWaiting({ action, state })
        },
        calledOff: () => state === "called off",
        untilCalledOff,
      }).then((value) => { end(); resolve(value) }, (cause) => { end(); reject(cause) })
    })
  }, [])
  /** The reader stops waiting. Whether there was anything to stop. */
  const stopWaiting = useCallback(() => {
    const asked = callOff.current !== null
    callOff.current?.()
    return asked
  }, [])
  return { waiting, waitFor, stopWaiting }
}
