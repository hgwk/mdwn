import { useEffect, useState } from "react"

import { TrashSupport as ReadTrashSupport } from "../../wailsjs/go/main/App"
import type { workspace } from "../../wailsjs/go/models"

const checking: workspace.TrashSupport = {
  supported: false,
  platform: "unknown",
  displayName: "Trash",
  recoverable: false,
  reason: "Trash support is still being checked.",
}

/** Shown when the check itself failed. Saying it is still being checked would
    tell the reader to keep waiting for something that is not coming. */
const unknown: workspace.TrashSupport = {
  ...checking,
  reason: "Trash support could not be determined.",
}

export function useTrashSupport() {
  const [support, setSupport] = useState<workspace.TrashSupport>(checking)
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const result = await ReadTrashSupport()
        if (active) setSupport(result)
      } catch {
        // Covers both a rejected call and one that throws before returning a
        // promise, which a .catch on the result would miss.
        if (active) setSupport(unknown)
      }
    })()
    return () => { active = false }
  }, [])
  return support
}
