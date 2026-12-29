import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { changeKey, findChangedDocuments, onClearChangedDocuments, publishChangedDocuments } from "@/lib/changed-documents"
import { findWorkspaceEntry } from "@/lib/workspace-snapshot"
import type { WorkspaceEntry } from "@/types"

interface ChangedDocumentsSource {
  activePath: string | null
  snapshot: { tree: WorkspaceEntry[] } | null
  openDocument: (path: string) => Promise<unknown>
}

/**
 * Keeps which documents another program changed or made while the app is open,
 * until each has been in front. The listing says which were changed, leaving
 * out what MDWN wrote itself; what the reader has looked at is kept here, in
 * memory only.
 */
export function useChangedDocumentMarks({ activePath, snapshot, openDocument }: ChangedDocumentsSource) {
  const seen = useRef(new Set<string>())
  const [cleared, setCleared] = useState(0)
  const tree = snapshot?.tree

  const { changed, next } = useMemo(() => {
    const front = activePath ? findWorkspaceEntry(tree, activePath) : null
    if (front?.outside) seen.current.add(changeKey(front))
    return findChangedDocuments(tree ?? [], seen.current, activePath)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePath, tree, cleared])

  useLayoutEffect(() => publishChangedDocuments(changed), [changed])

  const latest = useRef({ tree, next, openDocument })
  latest.current = { tree, next, openDocument }
  useEffect(() => onClearChangedDocuments(() => {
    const look = (entries: WorkspaceEntry[]) => entries.forEach((entry) => {
      if (entry.outside) seen.current.add(changeKey(entry))
      look(entry.children ?? [])
    })
    look(latest.current.tree ?? [])
    setCleared((count) => count + 1)
  }), [])

  return {
    anyChanged: next !== undefined,
    openNextChanged: useCallback(() => {
      if (latest.current.next) void latest.current.openDocument(latest.current.next)
    }, []),
  }
}
