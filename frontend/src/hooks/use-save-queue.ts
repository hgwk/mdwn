import { useCallback, useRef, type MutableRefObject } from "react"

interface SaveSuspension { paths: Set<string>; pendingPaths: Set<string> }

/** The saves under way, one at a time for each path, and what holds them back:
    a suspension stops new ones starting, and an epoch moved on tells one already
    running that its answer is about a document no longer there. */
export function useSaveQueue(savingPaths: MutableRefObject<Set<string>>, refreshSaveState: () => void) {
  const suspensions = useRef(new Set<SaveSuspension>())
  const pathEpochs = useRef(new Map<string, number>())
  const saves = useRef(new Map<string, Promise<boolean>>())
  const isSuspended = useCallback((path: string) => {
    for (const suspension of suspensions.current) if (suspension.paths.has(path)) return true
    return false
  }, [])
  const invalidatePaths = useCallback((paths: Iterable<string>) => {
    for (const path of paths) pathEpochs.current.set(path, (pathEpochs.current.get(path) ?? 0) + 1)
  }, [])
  const enqueueSave = useCallback((path: string, task: (isCurrent: () => boolean) => Promise<boolean>) => {
    const previous = saves.current.get(path)
    const epoch = pathEpochs.current.get(path) ?? 0
    savingPaths.current.add(path)
    refreshSaveState()
    let request!: Promise<boolean>
    request = (async () => {
      if (previous) await previous
      const isCurrent = () => (pathEpochs.current.get(path) ?? 0) === epoch
      if (isSuspended(path) || !isCurrent()) return false
      return task(isCurrent)
    })().finally(() => {
      if (saves.current.get(path) === request) {
        saves.current.delete(path)
        savingPaths.current.delete(path)
      }
      refreshSaveState()
    })
    saves.current.set(path, request)
    return request
  }, [isSuspended, refreshSaveState, savingPaths])
  /** Holds new saves back and waits for those under way, or until `givenUp`. One
      still under way then is left to answer as any save, and the next waits for it. */
  const suspendAndWaitForSaves = useCallback(async (paths: string[], givenUp?: Promise<void>) => {
    const suspension = { paths: new Set(paths), pendingPaths: new Set(paths) }
    suspensions.current.add(suspension)
    let stopped = false
    const stop = givenUp?.then(() => { stopped = true })
    while (!stopped) {
      const pending = [...suspension.pendingPaths]
        .map((path) => saves.current.get(path))
        .filter(Boolean) as Promise<boolean>[]
      if (!pending.length) break
      await Promise.race([Promise.allSettled(pending), stop ?? new Promise(() => {})])
    }
    if (!stopped) invalidatePaths(suspension.pendingPaths)
    return () => { suspensions.current.delete(suspension) }
  }, [invalidatePaths])
  return { saves, suspensions, isSuspended, invalidatePaths, enqueueSave, suspendAndWaitForSaves }
}
