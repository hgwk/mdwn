import { useCallback, useState } from "react"

const storageKey = "mdwn.recent-folders"
const folderLimit = 10

function stored(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]")
    return Array.isArray(value) ? value.filter((path): path is string => typeof path === "string") : []
  } catch {
    return []
  }
}

/** The folders opened before, newest first. Only their paths are kept. */
export function useRecentFolders() {
  const [folders, setFolders] = useState(stored)
  const change = useCallback((next: (current: string[]) => string[]) => {
    const folders = next(stored()).slice(0, folderLimit)
    localStorage.setItem(storageKey, JSON.stringify(folders))
    setFolders(folders)
  }, [])
  return {
    folders,
    remember: useCallback((path: string) => change((current) => [path, ...current.filter((each) => each !== path)]), [change]),
    forget: useCallback((path: string) => change((current) => current.filter((each) => each !== path)), [change]),
    clear: useCallback(() => change(() => []), [change]),
  }
}
