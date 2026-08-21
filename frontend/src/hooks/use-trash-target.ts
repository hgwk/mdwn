import { useCallback, useLayoutEffect, useRef, useState } from "react"

import type { TrashTarget, WorkspaceEntry } from "@/types"

type InspectTrashTarget = (entry: WorkspaceEntry) => Promise<TrashTarget | null>

/** Keep the dialog coupled to the workspace and inspection request that opened
    it. A late inspection must not resurrect a target after a folder switch. */
export function useTrashTarget(
  workspacePath: string | undefined,
  activationEpoch: number,
  inspect: InspectTrashTarget,
) {
  const [target, setTarget] = useState<TrashTarget | null>(null)
  const requestGeneration = useRef(0)

  useLayoutEffect(() => {
    requestGeneration.current += 1
    setTarget(null)
    return () => { requestGeneration.current += 1 }
  }, [activationEpoch, workspacePath])

  const request = useCallback((entry: WorkspaceEntry) => {
    const generation = ++requestGeneration.current
    setTarget(null)
    void inspect(entry).then((inspected) => {
      if (inspected && requestGeneration.current === generation) setTarget(inspected)
    })
  }, [inspect])
  const changeOpen = useCallback((open: boolean) => {
    if (!open) {
      requestGeneration.current += 1
      setTarget(null)
    }
  }, [])

  return { target, request, changeOpen }
}
