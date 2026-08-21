import { useCallback } from "react"

import type { RenameResult, WorkspaceEntry } from "@/types"

type RemapFavorites = (result: RenameResult) => void

/** Keep tree-row callbacks stable: changing either function re-renders every
    memoized row in a large workspace. */
export function useFavoriteEntryActions(
  remap: RemapFavorites,
  move: (path: string, target: string, sourceIdentity: string, targetIdentity: string) => Promise<RenameResult>,
  rename: (path: string, name: string, identity: string) => Promise<RenameResult>,
) {
  const moveAndRemap = useCallback(async (
    path: string, target: string, sourceIdentity: string, targetIdentity: string,
  ) => {
    remap(await move(path, target, sourceIdentity, targetIdentity))
  }, [move, remap])

  const renameAndRemap = useCallback(async (entry: WorkspaceEntry, name: string) => {
    remap(await rename(entry.path, name, entry.identity ?? ""))
  }, [remap, rename])

  return { moveAndRemap, renameAndRemap }
}
