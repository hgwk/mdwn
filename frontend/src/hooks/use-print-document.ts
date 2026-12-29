import { useCallback, useRef, useState } from "react"

import type { useWorkspace } from "@/hooks/use-workspace"
import { displayErrorMessage } from "@/lib/go-error-message"

type PrintingWorkspace = Pick<ReturnType<typeof useWorkspace>, "snapshot" | "documents" | "activePath" | "reportActionError">

/** For the notice to be on screen: a long text is drawn in one go, and nothing
    else is while it is. */
const NOTICE_MS = 50

/** Prints the document in front as it stands in the editor, saved or not. The
    text is taken at the press: the window goes on while the paper is drawn. */
export function usePrintDocument(workspace: PrintingWorkspace) {
  const latest = useRef(workspace)
  latest.current = workspace
  const busy = useRef(false)
  /** The document being made ready, until the system's dialog is asked for. */
  const [preparing, setPreparing] = useState<string | null>(null)

  const print = useCallback(() => {
    const { snapshot, documents, activePath } = latest.current
    const active = documents.find((document) => document.path === activePath)
    if (!snapshot || !active || busy.current) return
    const printed = { content: active.content, title: active.name, location: { workspacePath: snapshot.path, documentPath: active.path } }
    busy.current = true
    setPreparing(active.path)
    Promise.all([import("@/editor/print-document"), new Promise((resolve) => setTimeout(resolve, NOTICE_MS))])
      .then(([{ printDocument }]) => printDocument(printed, () => setPreparing(null)))
      .catch((cause: unknown) => latest.current.reportActionError(displayErrorMessage(cause)))
      .finally(() => {
        busy.current = false
        setPreparing(null)
      })
  }, [])

  return { print, preparing }
}
