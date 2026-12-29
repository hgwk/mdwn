import { useEffect, useRef } from "react"

import type { useWorkspace } from "@/hooks/use-workspace"
import { forgetHistory } from "@/lib/editor-history"

/** Drops what is kept of a document's editor once the document is closed. The
    one in front hands its state over as it leaves the screen, which is done by
    the time this runs. */
export function useForgetClosed({ documents, sessionIdForPath }: Pick<ReturnType<typeof useWorkspace>, "documents" | "sessionIdForPath">) {
  const before = useRef(new Set<number>())
  useEffect(() => {
    const open = new Set(documents.flatMap(({ path }) => sessionIdForPath(path) ?? []))
    for (const session of before.current) if (!open.has(session)) forgetHistory(session)
    before.current = open
  }, [documents, sessionIdForPath])
}
