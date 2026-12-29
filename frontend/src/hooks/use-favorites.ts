import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  formatAbsolutePath, isSameOrDescendant, parseAbsolutePath, relativePathSegments, remapPath,
} from "@/lib/remap-path"
import { movedEntries } from "@/lib/moved-entries"
import type { RenameResult, TrashResult, WorkspaceEntry } from "@/types"

/** Stars are the reader's own curation, and nothing else records them.
 *
 *  They used to be stored under the workspace's path, holding absolute paths.
 *  Both halves broke on one ordinary action: renaming the workspace folder in
 *  Finder and opening it again showed an empty Favorites section, with the old key
 *  still in storage holding paths that no longer existed. Measured in the app.
 *
 *  A folder's identity - the device and inode the rest of the app already uses as
 *  its guard - does not change when the folder is renamed, and neither does a path
 *  relative to it. So the identity is the key and the paths inside are relative.
 *  Callers still speak in absolute paths, because that is what the tree draws. */
const storagePrefix = "mdwn.favorites.v2:"
const legacyPrefix = "mdwn.favorites.v1:"

function readStored(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]")
    return Array.isArray(value) ? value.filter((path): path is string => typeof path === "string") : []
  } catch {
    return []
  }
}

function relativeTo(root: string, path: string): string | null {
  const segments = relativePathSegments(root, path)
  return segments?.length ? segments.join("/") : null
}

function absoluteIn(root: string, relative: string): string {
  const parsed = parseAbsolutePath(root)
  if (!parsed) return root.endsWith("/") ? `${root}${relative}` : `${root}/${relative}`
  return formatAbsolutePath(parsed, [...parsed.segments, ...relative.split("/").filter(Boolean)])
}

/** Without an identity there is nothing stable to key on, so this keeps the old
    behaviour rather than inventing one: the path, which is at least correct until
    the folder moves. */
function storageKey(workspacePath: string, workspaceIdentity: string): string {
  return workspaceIdentity ? storagePrefix + workspaceIdentity : storagePrefix + workspacePath
}

/** Stars collected by the path-keyed version are adopted once, so upgrading does
    not silently discard them. */
function adoptLegacy(workspacePath: string, key: string): string[] {
  const legacyKey = legacyPrefix + workspacePath
  const legacy = readStored(legacyKey)
  if (!legacy.length) return []
  const relative = legacy
    .map((path) => relativeTo(workspacePath, path))
    .filter((path): path is string => path !== null)
  localStorage.setItem(key, JSON.stringify(relative))
  localStorage.removeItem(legacyKey)
  return relative
}

export function useFavorites(workspacePath: string | null, workspaceIdentity: string, tree?: WorkspaceEntry[]) {
  const [paths, setPaths] = useState<string[]>([])

  useEffect(() => {
    if (!workspacePath) {
      setPaths([])
      return
    }
    const key = storageKey(workspacePath, workspaceIdentity)
    const stored = readStored(key)
    setPaths(stored.length ? stored : adoptLegacy(workspacePath, key))
  }, [workspaceIdentity, workspacePath])

  const write = useCallback((next: string[]) => {
    if (workspacePath) {
      localStorage.setItem(storageKey(workspacePath, workspaceIdentity), JSON.stringify(next))
    }
    return next
  }, [workspaceIdentity, workspacePath])

  // A star goes with what it was put on when another program renames or moves
  // that, by comparing each listing of the folder with the one before.
  const listed = useRef<{ workspacePath: string | null; tree?: WorkspaceEntry[] }>({ workspacePath: null })
  useEffect(() => {
    const before = listed.current
    listed.current = { workspacePath, tree }
    if (!workspacePath || before.workspacePath !== workspacePath || before.tree === tree) return
    setPaths((current) => {
      const moved = movedEntries(before.tree, tree, current.map((path) => absoluteIn(workspacePath, path)))
      if (!moved.size) return current
      return write([...new Set(current.map((path) => {
        const to = moved.get(absoluteIn(workspacePath, path))
        return (to && relativeTo(workspacePath, to)) ?? path
      }))])
    })
  }, [tree, workspacePath, write])

  const toggle = useCallback((path: string) => {
    if (!workspacePath) return
    const relative = relativeTo(workspacePath, path)
    if (relative === null) return
    setPaths((current) => write(
      current.includes(relative) ? current.filter((item) => item !== relative) : [...current, relative],
    ))
  }, [workspacePath, write])

  const remap = useCallback((result: Pick<RenameResult, "oldPath" | "newPath" | "isDir">) => {
    if (!workspacePath) return
    const from = relativeTo(workspacePath, result.oldPath)
    const to = relativeTo(workspacePath, result.newPath)
    if (from === null || to === null) return
    setPaths((current) => write(current.map((path) => remapPath(path, from, to, result.isDir))))
  }, [workspacePath, write])

  const remove = useCallback((result: TrashResult) => {
    if (!workspacePath) return
    const gone = relativeTo(workspacePath, result.path)
    if (gone === null) return
    setPaths((current) => write(current.filter((path) => !isSameOrDescendant(path, gone))))
  }, [workspacePath, write])

  return {
    paths,
    pathSet: useMemo(
      () => new Set(workspacePath ? paths.map((path) => absoluteIn(workspacePath, path)) : []),
      [paths, workspacePath],
    ),
    toggle,
    remap,
    remove,
  }
}
