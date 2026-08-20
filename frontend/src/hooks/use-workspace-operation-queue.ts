import { useCallback, useRef } from "react"

/** Backend workspace activation mutates one shared Go service. Keeping the
    complete select/open/confirm sequence in invocation order prevents a late
    result from leaving that service on a different folder than the UI. */
export function useWorkspaceOperationQueue() {
  const tail = useRef<Promise<void>>(Promise.resolve())

  return useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.current.then(operation, operation)
    tail.current = result.then(() => undefined, () => undefined)
    return result
  }, [])
}
