import { useCallback, useLayoutEffect, useMemo, useState } from "react"

import type { ComparisonCandidate } from "@/components/comparison-dialog"
import { tabLabels } from "@/lib/document-labels"
import type { DocumentSession } from "@/types"

/**
 * Which two open documents are being compared.
 *
 * A pair the reader chose, held by session id: the app's own answer to which open
 * document this is, as opposed to which path it currently has. Not by index,
 * because a tab closing would move an index onto a different file, and comparing
 * the wrong two documents is worse than comparing none. An id is never handed to
 * a different document, so it keeps that.
 *
 * It used to be held by path, which has the same safety and one hole: a rename
 * changes the path. A renamed document had not left the open set - it was still
 * open, still active, and its tab had already followed the new name - but both
 * sides were looked up by a path nothing answered to any more, so the comparison
 * ended and the reader was put back in a single editor with nothing said. The
 * editor beside it is keyed on the session id for this same reason.
 *
 * It ends when either document leaves the open set, and when the reader moves off
 * the one they were comparing from. It used to re-aim at whatever became active
 * instead, which is wrong for every way the active document changes without
 * anyone asking to compare - pressing Cmd+N while comparing alpha with beta made
 * the pane read "Comparing brand-new with beta", an empty column against a
 * document, measured in the running app. The pane names two documents and must
 * not show a pair the tab strip no longer agrees with.
 */
export function useDocumentComparison(
  documents: DocumentSession[],
  activePath: string | null,
  sessionIdForPath: (path: string) => number | undefined,
) {
  const [pair, setPair] = useState<{ left: number; right: number } | null>(null)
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

  const sideFor = (id: number | undefined) =>
    id === undefined ? null : documents.find((document) => sessionIdForPath(document.path) === id) ?? null
  const left = sideFor(pair?.left)
  const right = sideFor(pair?.right)
  const activeId = activePath === null ? undefined : sessionIdForPath(activePath)
  const showing = Boolean(pair && left && right && activeId !== undefined && activeId === pair.left)

  useLayoutEffect(() => {
    if (!pair) return
    const open = (id: number) => documents.some((document) => sessionIdForPath(document.path) === id)
    if (!open(pair.left) || !open(pair.right) || activeId !== pair.left) setPair(null)
  }, [activeId, documents, pair, sessionIdForPath])

  return {
    picking,
    openPicker: () => setPicking(true),
    setPicking,
    candidates,
    activeLabel: activePath ? labelFor(activePath) : "",
    compareWith: (path: string) => {
      const chosen = sessionIdForPath(path)
      if (activeId !== undefined && chosen !== undefined) setPair({ left: activeId, right: chosen })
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
