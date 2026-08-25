import { useCallback, useRef } from "react"

import type { EditorMode } from "@/hooks/use-editor-mode"

interface SafeEditorModeToggleOptions {
  mode: EditorMode
  activePath: string | null
  dirty: boolean
  saveDocument: (path: string) => Promise<boolean>
  toggle: () => void
}

/** Entering formatted mode gives the renderer the main thread briefly. Settle the
    source first so even a force-quit during that work cannot lose the edit. */
export function useSafeEditorModeToggle(options: SafeEditorModeToggleOptions) {
  const latest = useRef(options)
  const pending = useRef(false)
  latest.current = options

  return useCallback(async () => {
    if (pending.current) return
    const current = latest.current
    if (current.mode === "formatted" || !current.activePath || !current.dirty) {
      current.toggle()
      return
    }

    pending.current = true
    const path = current.activePath
    try {
      if (!(await current.saveDocument(path))) return
      const next = latest.current
      if (next.mode === "source" && next.activePath === path) next.toggle()
    } finally {
      pending.current = false
    }
  }, [])
}
