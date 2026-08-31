import { useCallback, useRef } from "react"

import type { EditorMode } from "@/hooks/use-editor-mode"
import { shortenName } from "@/lib/display-name"
import { pathName } from "@/lib/remap-path"

interface SafeEditorModeToggleOptions {
  mode: EditorMode
  activePath: string | null
  dirty: boolean
  saveDocument: (path: string) => Promise<boolean>
  toggle: () => void
  /** Told when the view stays put because the source would not settle. The
      footer's compare control carries the rule this answers - "so it never
      invites a press that refuses" - and this press does refuse: measured in the
      running app, an enabled toggle reporting aria-pressed="false" that did
      nothing at all, twice, while the save-failure banner sat above it. Said
      rather than forbidden, because the press retries the save and a reader who
      has since fixed the folder should get their view. */
  onRefused?: (message: string) => void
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
      if (!(await current.saveDocument(path))) {
        // The banner above says the save failed; only this says why the view did
        // not change with it. Past tense on purpose: this strip stays until the
        // reader dismisses it, like every other action error, and a present-tense
        // claim about the view goes false the moment a later press succeeds -
        // measured, with the message still on screen beside the new preview.
        latest.current.onRefused?.(
          `\u201C${shortenName(pathName(path))}\u201D stayed in the Markdown source view: the edit could not be saved.`,
        )
        return
      }
      const next = latest.current
      if (next.mode === "source" && next.activePath === path) next.toggle()
    } finally {
      pending.current = false
    }
  }, [])
}
