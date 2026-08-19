import { useEffect, useState } from "react"

import { TrashSupport as ReadTrashSupport } from "../../wailsjs/go/main/App"
import type { workspace } from "../../wailsjs/go/models"

const unavailable: workspace.TrashSupport = {
  supported: false,
  platform: "unknown",
  displayName: "Trash",
  recoverable: false,
  reason: "Trash support is still being checked.",
}

export function useTrashSupport() {
  const [support, setSupport] = useState<workspace.TrashSupport>(unavailable)
  useEffect(() => {
    let active = true
    void ReadTrashSupport().then((result) => {
      if (active) setSupport(result)
    })
    return () => { active = false }
  }, [])
  return support
}
