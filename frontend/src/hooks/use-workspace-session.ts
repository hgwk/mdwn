import { useCallback, useEffect, useRef, useState } from "react"

import { ReadDocument } from "../../wailsjs/go/main/App"
import type { useWorkspace } from "@/hooks/use-workspace"
import { editorPositionOf, onEditorPosition, rememberEditorPosition } from "@/lib/editor-position"
import { documentsIn } from "@/lib/quick-open"
import { abandonedRestore, clearRestoring, markRestoring, type StoredTab, storedTabs, storeTabs } from "@/lib/workspace-tabs"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "snapshot" | "snapshotRef" | "documents" | "documentsRef" | "activePath" | "activationEpoch"
  | "replaceDocuments" | "sessionIdForPath" | "activateDocument">

/**
 * A folder comes back with the tabs it had open, the one in front, and the
 * place in each - at launch, and on switching back to it. Only paths and
 * offsets are kept, in this window's own preferences; the text is read from
 * disk again, and a document that has gone is left out.
 *
 * Says whether they are still on their way.
 */
export function useWorkspaceSession(workspace: Workspace) {
  const latest = useRef(workspace)
  latest.current = workspace
  const { activationEpoch, activePath, documents } = workspace
  // Nothing is stored for an activation until its own tabs are back, or the
  // empty strip every folder opens with would be written over them.
  const [restoredEpoch, setRestoredEpoch] = useState(-1)
  // Read once, before this run writes a mark of its own.
  const [abandoned] = useState(abandonedRestore)

  // Tabs whose documents could not be read this time - a drive asleep, a share
  // that dropped. Not shown, but stored in their slots for the next launch,
  // until the reader opens the document some other way.
  const unread = useRef<{ tabs: { tab: StoredTab; index: number }[]; front: string | null }>({ tabs: [], front: null })

  useEffect(() => {
    const snapshot = latest.current.snapshot
    unread.current = { tabs: [], front: null }
    if (!snapshot) return
    let cancelled = false
    const restore = async () => {
      // The first folder of this run only: choosing it again is asking for it.
      if (abandoned === snapshot.path && activationEpoch === 1) return
      const stored = storedTabs(snapshot.path)
      const listed = new Set(documentsIn(snapshot.tree).map((item) => item.path))
      const wanted = stored.tabs.filter((tab) => listed.has(tab.path))
      if (!wanted.length) return
      markRestoring(snapshot.path)
      const reads = await Promise.allSettled(wanted.map((tab) => ReadDocument(tab.path)))
      // Another folder can have been opened and not drawn yet, before which
      // nothing cancels this.
      if (cancelled || latest.current.snapshotRef.current?.path !== snapshot.path) return
      const read = reads.flatMap((result) => result.status === "fulfilled" ? [result.value] : [])
      const failed = wanted.map((tab, index) => ({ tab, index })).filter(({ index }) => reads[index].status === "rejected")
      unread.current = { tabs: failed, front: failed.some(({ tab }) => tab.path === stored.active) ? stored.active : null }
      if (!read.length) return
      const { documentsRef, replaceDocuments, sessionIdForPath, activateDocument } = latest.current
      // Opened by the reader while these were being read, perhaps typed in
      // since: those stay as they are, and only take their old slot.
      const already = new Map(documentsRef.current.map((document) => [document.path, document]))
      const returning = new Set(read.map((document) => document.path))
      replaceDocuments((current) => [
        ...read.map((document) => already.get(document.path) ?? { ...document, dirty: false }),
        ...current.filter((document) => !returning.has(document.path)),
      ])
      for (const { path, place } of wanted) {
        const session = sessionIdForPath(path)
        if (!place || already.has(path) || session === undefined) continue
        rememberEditorPosition(session, { ...place, scroll: null, documentLength: 0 })
      }
      const front = stored.active && returning.has(stored.active) ? stored.active : read[0].path
      activateDocument((current) => current ?? front)
    }
    void restore().finally(() => { if (!cancelled) setRestoredEpoch(activationEpoch) })
    return () => { cancelled = true }
  }, [abandoned, activationEpoch])

  const store = useCallback(() => {
    const { snapshot, documentsRef, activePath: active, sessionIdForPath, activationEpoch: epoch } = latest.current
    if (!snapshot || restoredEpoch !== epoch || latest.current.snapshotRef.current?.path !== snapshot.path) return
    const tabs: StoredTab[] = documentsRef.current.map(({ path }) => {
      const position = editorPositionOf(sessionIdForPath(path) ?? -1)
      if (!position) return { path }
      const { anchor, head, topOffset } = position
      return { path, place: { anchor, head, topOffset } }
    })
    unread.current.tabs = unread.current.tabs.filter(({ tab }) => !tabs.some((open) => open.path === tab.path))
    for (const { tab, index } of unread.current.tabs) tabs.splice(index, 0, tab)
    storeTabs(snapshot.path, { active: active ?? unread.current.front, tabs })
  }, [restoredEpoch])

  // The editor in front has been built by the time this runs, being inside.
  useEffect(() => { if (restoredEpoch >= 0) clearRestoring() }, [restoredEpoch])
  // The paths, not the documents: those are new objects at every keystroke.
  const openPaths = documents.map((document) => document.path).join("\n")
  useEffect(store, [store, openPaths, activePath])
  useEffect(() => onEditorPosition(store), [store])
  return restoredEpoch !== activationEpoch
}
