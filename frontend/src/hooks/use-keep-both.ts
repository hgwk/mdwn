import { useCallback, useEffect, useState } from "react"

import { loadComparison } from "@/components/comparison-pane"
import type { ComparedPair } from "@/editor/create-comparison"
import type { useWorkspace } from "@/hooks/use-workspace"
import type { DocumentSaveIssue } from "@/lib/document-save-issue"
import { linesOnlyOnDisk } from "@/lib/lines-only-on-disk"
import type { MergedChanges, OverlappingChanges } from "@/lib/merge-changes"
import { t } from "@/lib/i18n"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "saveIssue" | "saveIssueBusy" | "documentsRef" | "activePath" | "activateDocument" | "keepBoth">

interface Found {
  issue: DocumentSaveIssue
  /** The reader's text the changes were put into. */
  mine: string
  outcome: MergedChanges | OverlappingChanges | null
  /** How many lines on disk the reader has not seen, which go if their text is kept. */
  removes: number
}

/**
 * A document edited here and changed on disk, with both changes in it: worked
 * out while the conflict is on screen, shown beside the reader's version, and
 * written only when they choose it. Where the two changes meet it is not
 * offered, and the line is named.
 */
export function useKeepBoth(workspace: Workspace) {
  const { saveIssue, saveIssueBusy, documentsRef, activePath, activateDocument, keepBoth } = workspace
  const [found, setFound] = useState<Found | null>(null)
  const [shown, setShown] = useState<DocumentSaveIssue | null>(null)

  useEffect(() => {
    if (saveIssue?.kind !== "conflict" || saveIssue.diskContent === undefined) return
    const { path, baseContent, diskContent } = saveIssue
    let left = false
    void import("@/lib/merge-changes").then(({ mergeChanges }) => {
      const mine = documentsRef.current.find((document) => document.path === path)?.content
      if (left || mine === undefined) return
      setFound({
        issue: saveIssue, mine,
        outcome: baseContent === undefined ? null : mergeChanges(baseContent, mine, diskContent),
        removes: linesOnlyOnDisk(baseContent, mine, diskContent),
      })
    })
    return () => { left = true }
  }, [documentsRef, saveIssue])

  // Each answer, and each change to either side, makes another issue.
  const current = found && found.issue === saveIssue ? found : null
  // While the next is worked out, what was said of the one before stays: a
  // program that keeps writing would make the strip jump each time.
  const told = found && saveIssue?.kind === "conflict" && found.issue.path === saveIssue.path ? found : null
  const merged = current?.outcome && "text" in current.outcome ? current.outcome : null
  const showing = shown !== null && shown === current?.issue && merged !== null && activePath === shown.path
  useEffect(() => { if (!showing) setShown(null) }, [showing])

  const preview = useCallback(() => {
    if (!current || !merged) return
    void loadComparison()
    activateDocument(current.issue.path)
    setShown(current.issue)
  }, [activateDocument, current, merged])
  const keep = useCallback(async () => {
    if (current && merged) await keepBoth(current.issue, current.mine, merged)
  }, [current, keepBoth, merged])

  const comparison: ComparedPair | null = showing && current ? {
    left: { label: t("Your version"), content: current.mine, path: current.issue.path },
    right: { label: t("Both changes together"), content: merged.text, path: current.issue.path, otherVersion: true },
  } : null
  return {
    offer: !told?.outcome ? null : "overlapLine" in told.outcome ? told.outcome : "ready" as const,
    removes: told?.removes ?? 0,
    comparison,
    busy: saveIssueBusy,
    preview, keep, cancel: useCallback(() => setShown(null), []),
  }
}
