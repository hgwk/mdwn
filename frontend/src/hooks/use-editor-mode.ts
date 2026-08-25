import { useCallback, useState } from "react"

export type EditorMode = "source" | "formatted"

const storageKey = "mdwn.editor-mode"

function initialMode(): EditorMode {
  return localStorage.getItem(storageKey) === "formatted" ? "formatted" : "source"
}

export function useEditorMode() {
  const [mode, setMode] = useState<EditorMode>(initialMode)
  const remember = useCallback((next: EditorMode) => {
    localStorage.setItem(storageKey, next)
    setMode(next)
  }, [])
  const toggle = useCallback(() => {
    setMode((current) => {
      const next = current === "source" ? "formatted" : "source"
      localStorage.setItem(storageKey, next)
      return next
    })
  }, [])
  return { mode, toggle, setMode: remember }
}
