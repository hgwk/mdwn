import { useCallback, useEffect, useRef, useState } from "react"

/** How far back the reader can go. */
const historyLimit = 50

/**
 * Back and forward through the documents shown, as Obsidian's Cmd+Option+Left
 * and Right go: after following a link, back is where the link was. Showing a
 * document by any other route starts a new branch, dropping what was ahead.
 *
 * A step passes over a document that is no longer in the workspace - renamed,
 * moved, deleted - rather than opening a path that is gone, and another
 * workspace starts the trail again.
 */
export function useDocumentHistory(
  activePath: string | null,
  show: (path: string) => void,
  workspacePath: string | null,
  exists: (path: string) => boolean,
) {
  const trail = useRef<string[]>([])
  const at = useRef(-1)
  // Documents steps have asked for and not yet seen arrive. Two quick steps
  // can each land before the window draws, and the first landing is not a
  // new navigation either.
  const landing = useRef(new Set<string>())

  useEffect(() => {
    trail.current = []
    at.current = -1
    landing.current.clear()
  }, [workspacePath])

  useEffect(() => {
    if (!activePath) return
    // Arriving where the trail already points is a step landing, however many
    // steps were taken before the window drew again.
    if (landing.current.delete(activePath) || trail.current[at.current] === activePath) return
    landing.current.clear()
    const kept = trail.current.slice(0, at.current + 1)
    kept.push(activePath)
    trail.current = kept.slice(-historyLimit)
    at.current = trail.current.length - 1
  }, [activePath])

  const step = useCallback((by: 1 | -1) => {
    for (let next = at.current + by; next >= 0 && next < trail.current.length; next += by) {
      if (!exists(trail.current[next])) continue
      at.current = next
      landing.current.add(trail.current[next])
      show(trail.current[next])
      return
    }
  }, [exists, show])

  // Settled after every render: the trail is in refs, and a document can leave
  // the workspace without the one in front changing.
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  useEffect(() => {
    setCanGoBack(trail.current.slice(0, Math.max(0, at.current)).some(exists))
    setCanGoForward(trail.current.slice(at.current + 1).some(exists))
  })

  return { back: () => step(-1), forward: () => step(1), canGoBack, canGoForward }
}
