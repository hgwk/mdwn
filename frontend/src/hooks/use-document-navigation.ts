import { useMemo } from "react"

import { useDocumentHistory } from "@/hooks/use-document-history"
import { documentsIn } from "@/lib/quick-open"
import { neighbourTab } from "@/lib/tab-cycle"
import type { WorkspaceEntry } from "@/types"

interface NavigationSource {
  documents: readonly { path: string }[]
  activePath: string | null
  snapshot: { path: string, tree: WorkspaceEntry[] } | null
  activateDocument: (path: string) => void
  openDocument: (path: string) => Promise<unknown>
}

/** The window's ways between documents: the next and previous tab, and back
    and forward through the documents shown. */
export function useDocumentNavigation(workspace: NavigationSource) {
  const inWorkspace = useMemo(
    () => new Set(documentsIn(workspace.snapshot?.tree ?? []).map((item) => item.path)),
    [workspace.snapshot],
  )
  const trail = useDocumentHistory(
    workspace.activePath,
    (path) => void workspace.openDocument(path),
    workspace.snapshot?.path ?? null,
    (path) => inWorkspace.has(path),
  )
  const showTab = (step: 1 | -1) => {
    const path = neighbourTab(workspace.documents, workspace.activePath, step)
    if (path && path !== workspace.activePath) workspace.activateDocument(path)
  }
  return {
    onNextTab: () => showTab(1),
    onPreviousTab: () => showTab(-1),
    onBack: trail.back,
    onForward: trail.forward,
    nothingFor: [...(trail.canGoBack ? [] : ["go-back"]), ...(trail.canGoForward ? [] : ["go-forward"])],
  }
}
