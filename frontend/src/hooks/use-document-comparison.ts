import { useCallback, useLayoutEffect, useMemo, useState } from "react"

import type { ComparisonCandidate } from "@/components/comparison-dialog"
import { tabLabels } from "@/lib/document-labels"
import type { DocumentSession } from "@/types"

/**
 * Which two open documents are being compared.
 *
 * A pair the reader chose, held by path rather than by index: a tab closing would
 * move an index onto a different file, and comparing the wrong two documents is
 * worse than comparing none.
 *
 * It ends when either document leaves the open set, and when the reader moves off
 * the one they were comparing from. It used to re-aim at whatever became active
 * instead, which is wrong for every way the active document changes without
 * anyone asking to compare - pressing Cmd+N while comparing alpha with beta made
 * the pane read "Comparing brand-new with beta", an empty column against a
 * document, measured in the running app. The pane names two documents and must
 * not show a pair the tab strip no longer agrees with.
 */
export function useDocumentComparison(documents: DocumentSession[], activePath: string | null) {
  const [pair, setPair] = useState<{ left: string; right: string } | null>(null)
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

  const sideFor = (path: string | undefined) =>
    path ? documents.find((document) => document.path === path) ?? null : null
  const left = sideFor(pair?.left)
  const right = sideFor(pair?.right)
  const showing = Boolean(pair && left && right && activePath === pair?.left)

  useLayoutEffect(() => {
    if (!pair) return
    const open = (path: string) => documents.some((document) => document.path === path)
    if (!open(pair.left) || !open(pair.right) || activePath !== pair.left) setPair(null)
  }, [activePath, documents, pair])

  return {
    picking,
    openPicker: () => setPicking(true),
    setPicking,
    candidates,
    activeLabel: activePath ? labelFor(activePath) : "",
    compareWith: (path: string) => {
      if (activePath) setPair({ left: activePath, right: path })
    },
    stopComparing: () => setPair(null),
    comparison: showing && left && right
      ? {
        left: { label: labelFor(left.path), content: left.content },
        right: { label: labelFor(right.path), content: right.content },
      }
      : null,
  }
}
