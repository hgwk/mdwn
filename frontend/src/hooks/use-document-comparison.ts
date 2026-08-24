import { useCallback, useLayoutEffect, useMemo, useState } from "react"

import type { ComparisonCandidate } from "@/components/comparison-dialog"
import { tabLabels } from "@/lib/document-labels"
import type { DocumentSession } from "@/types"

/**
 * Which two open documents are being compared.
 *
 * The other document is held by path rather than by index: a tab closing or a
 * rename would move an index onto a different file, and comparing the wrong two
 * documents is worse than comparing none. If the path leaves the open set the
 * comparison ends, which is also what happens when the reader switches to a
 * document that is not part of it - the pane draws two named documents, and it
 * should not be showing a pair the tab strip no longer agrees with.
 */
export function useDocumentComparison(documents: DocumentSession[], activePath: string | null) {
  const [otherPath, setOtherPath] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)

  const labels = useMemo(() => tabLabels(documents), [documents])
  const labelFor = useCallback(
    (path: string) => labels[documents.findIndex((document) => document.path === path)] ?? path,
    [documents, labels],
  )

  const candidates: ComparisonCandidate[] = useMemo(
    () => documents
      .filter((document) => document.path !== activePath)
      .map((document) => ({ path: document.path, label: labelFor(document.path) })),
    [activePath, documents, labelFor],
  )

  const other = documents.find((document) => document.path === otherPath) ?? null
  const active = documents.find((document) => document.path === activePath) ?? null
  const comparing = Boolean(active && other && active.path !== other.path)

  useLayoutEffect(() => {
    if (!otherPath) return
    const stillOpen = documents.some((document) => document.path === otherPath)
    if (!stillOpen || otherPath === activePath) setOtherPath(null)
  }, [activePath, documents, otherPath])

  return {
    picking,
    openPicker: () => setPicking(true),
    setPicking,
    candidates,
    activeLabel: activePath ? labelFor(activePath) : "",
    compareWith: (path: string) => setOtherPath(path),
    stopComparing: () => setOtherPath(null),
    comparison: comparing && active && other
      ? {
        left: { label: labelFor(active.path), content: active.content },
        right: { label: labelFor(other.path), content: other.content },
      }
      : null,
  }
}
