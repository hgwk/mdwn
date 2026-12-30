import { useCallback, useLayoutEffect, useMemo, useState } from "react"

import type { ComparisonCandidate } from "@/components/comparison-dialog"
import type { ComparedPair, ComparedSide } from "@/editor/create-comparison"
import { useComparedFiles } from "@/hooks/use-compared-files"
import { tabLabels } from "@/lib/document-labels"
import { pathName } from "@/lib/remap-path"
import type { DocumentSession } from "@/types"
import { t } from "@/lib/i18n"

/** A file read from disk to be compared, open or not. */
export interface ComparedFile { path: string; content: string; gone?: boolean }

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
 *
 * Or two files named by the mdwn command, which need not be open. They stay
 * until the reader brings another document to the front or opens another
 * folder; tabs coming back at launch are not the reader doing either.
 */
export function useDocumentComparison(
  documents: DocumentSession[],
  activePath: string | null,
  sessionIdForPath: (path: string) => number | undefined,
  folder?: string,
  tabsReturning = false,
) {
  const [files, setFiles] = useState<{ left: ComparedFile; right: ComparedFile; front?: number; folder?: string } | null>(null)
  const [pair, setPair] = useState<{ left: number; right: number } | null>(null)
  /** The active document as it was before it changed outside, to compare it with
      itself. Taken when asked for, and kept nowhere else. */
  const [before, setBefore] = useState<{ id: number; content: string } | null>(null)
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
  const itself = before !== null && before.id === activeId ? documents.find((document) => document.path === activePath) : undefined
  const showing = Boolean(pair && left && right && activeId !== undefined && activeId === pair.left)

  useLayoutEffect(() => {
    if (!pair) return
    const open = (id: number) => documents.some((document) => sessionIdForPath(document.path) === id)
    if (!open(pair.left) || !open(pair.right) || activeId !== pair.left) setPair(null)
  }, [activeId, documents, pair, sessionIdForPath])

  useLayoutEffect(() => {
    if (before && before.id !== activeId) setBefore(null)
  }, [activeId, before])

  useLayoutEffect(() => {
    if (!files || (files.front === activeId && files.folder === folder)) return
    const arriving = files.front === undefined && (files.folder === undefined || files.folder === folder)
    setFiles(arriving && (tabsReturning || activeId === undefined) ? { ...files, front: activeId, folder } : null)
  }, [activeId, files, folder, tabsReturning])

  useComparedFiles(files, (before, sides) => setFiles((current) => current === before ? { ...current, ...sides } : current))

  /** What the reader has typed, where the file is open. */
  const fileSides = files && [files.left, files.right].map(({ path, content, gone }) => {
    const open = documents.find((document) => document.path === path)
    return { path, name: pathName(path), content: open?.content ?? content, ...(gone ? { gone, otherVersion: !open } : {}) }
  })
  const fileLabels = fileSides && tabLabels(fileSides)
  const sideOf = ({ path, content }: DocumentSession): ComparedSide => ({ label: labelFor(path), content, path })
  let comparison: ComparedPair | null = null
  if (fileSides && fileLabels) {
    const [left, right] = fileSides.map(({ name: _, ...side }, index) => ({ ...side, label: fileLabels[index] }))
    comparison = { left, right }
  } else if (before && itself) {
    comparison = {
      left: { label: t("{name}, before it changed", { name: labelFor(itself.path) }), content: before.content, path: itself.path, otherVersion: true },
      right: sideOf(itself),
    }
  } else if (showing && left && right) comparison = { left: sideOf(left), right: sideOf(right) }

  return {
    picking,
    openPicker: () => setPicking(true),
    setPicking,
    candidates,
    activeLabel: activePath ? labelFor(activePath) : "",
    compareWith: (path: string) => {
      const chosen = sessionIdForPath(path)
      if (activeId === undefined || chosen === undefined) return
      setFiles(null)
      setBefore(null)
      setPair({ left: activeId, right: chosen })
    },
    compareWithBefore: (content: string) => {
      if (activeId === undefined) return
      setFiles(null)
      setPair(null)
      setBefore({ id: activeId, content })
    },
    compareFiles: (left: ComparedFile, right: ComparedFile) => {
      setPair(null)
      setBefore(null)
      setFiles({ left, right, front: activeId, folder })
    },
    stopComparing: () => {
      setPair(null)
      setBefore(null)
      setFiles(null)
    },
    comparison,
  }
}
