import { useCallback, useEffect, useMemo, useState } from "react"

import { isSameOrDescendant, remapPath } from "@/lib/remap-path"
import type { RenameResult, TrashResult } from "@/types"

const storagePrefix = "mdwn.favorites.v1:"

function readFavorites(workspacePath: string) {
  try {
    const value = JSON.parse(localStorage.getItem(storagePrefix + workspacePath) ?? "[]")
    return Array.isArray(value) ? value.filter((path): path is string => typeof path === "string") : []
  } catch {
    return []
  }
}

export function useFavorites(workspacePath: string | null) {
  const [paths, setPaths] = useState<string[]>([])

  useEffect(() => {
    setPaths(workspacePath ? readFavorites(workspacePath) : [])
  }, [workspacePath])

  const toggle = useCallback((path: string) => {
    if (!workspacePath) return
    setPaths((current) => {
      const next = current.includes(path) ? current.filter((item) => item !== path) : [...current, path]
      localStorage.setItem(storagePrefix + workspacePath, JSON.stringify(next))
      return next
    })
  }, [workspacePath])

  const remap = useCallback((result: RenameResult) => {
    if (!workspacePath) return
    setPaths((current) => {
      const next = current.map((path) => remapPath(path, result.oldPath, result.newPath, result.isDir))
      localStorage.setItem(storagePrefix + workspacePath, JSON.stringify(next))
      return next
    })
  }, [workspacePath])

  const remove = useCallback((result: TrashResult) => {
    if (!workspacePath) return
    setPaths((current) => {
      const next = current.filter((path) => !isSameOrDescendant(path, result.path))
      localStorage.setItem(storagePrefix + workspacePath, JSON.stringify(next))
      return next
    })
  }, [workspacePath])

  return {
    paths,
    pathSet: useMemo(() => new Set(paths), [paths]),
    toggle,
    remap,
    remove,
  }
}
