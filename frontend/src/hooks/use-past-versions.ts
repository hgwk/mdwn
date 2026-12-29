import { useCallback, useState } from "react"

import { KeepVersion, PastVersion, PastVersions } from "../../wailsjs/go/main/App"
import type { versions } from "../../wailsjs/go/models"
import { loadComparison } from "@/components/comparison-pane"
import type { ComparedPair } from "@/editor/create-comparison"
import { keepMergedState } from "@/editor/kept-state"
import type { useWorkspace } from "@/hooks/use-workspace"
import { displayErrorMessage } from "@/lib/go-error-message"
import { replacingText } from "@/lib/replacing-text"
import { versionTime } from "@/lib/version-time"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "activePath" | "documentsRef" | "sessionIdForPath" | "saveDocument" | "replaceText" | "reportActionError">

/**
 * What the document in front held before: a list to choose from, the chosen one
 * beside the text of now, and putting it back.
 *
 * Putting one back is an edit like any other, which undo takes out again. What
 * it replaces is saved and kept as a version first, so it can be found after
 * the undo history is gone too.
 */
export function usePastVersions(workspace: Workspace, showList: () => void) {
  const { activePath, documentsRef, sessionIdForPath, saveDocument, replaceText, reportActionError } = workspace
  const [listed, setListed] = useState<{ session: number; versions: versions.Version[] } | null>(null)
  const [shown, setShown] = useState<{ session: number; modifiedAt: number; content: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const session = activePath === null ? undefined : sessionIdForPath(activePath)

  /** By its session: the document can be renamed, or another take its path, while the disk answers. */
  const held = useCallback((id: number) => documentsRef.current.find((document) => sessionIdForPath(document.path) === id), [documentsRef, sessionIdForPath])
  const refused = useCallback((cause: unknown) => reportActionError(displayErrorMessage(cause)), [reportActionError])

  const list = useCallback(() => {
    if (activePath === null || session === undefined) return
    PastVersions(activePath).then((versions) => {
      setListed({ session, versions })
      showList()
    }, refused)
  }, [activePath, refused, session, showList])

  const choose = useCallback((id: string) => {
    const version = listed?.versions.find((one) => one.id === id)
    const path = listed && held(listed.session)?.path
    if (!version || !path) return
    void loadComparison()
    PastVersion(path, id).then((content) => setShown({ session: listed.session, modifiedAt: version.modifiedAt, content }), refused)
  }, [held, listed, refused])

  const restore = useCallback(async () => {
    const path = shown && held(shown.session)?.path
    if (!path || busy) return
    setBusy(true)
    try {
      // One that cannot be saved says so itself, above the document.
      if (!await saveDocument(path)) return
      await KeepVersion(path)
      const now = held(shown.session)
      if (!now) return
      if (now.content !== shown.content) {
        keepMergedState(shown.session, now.content, replacingText(now.content, shown.content))
        replaceText((current) => current.map((document) => document.path === now.path ? { ...document, content: shown.content, dirty: true } : document))
      }
      setShown(null)
    } catch (cause) {
      refused(cause)
    } finally {
      setBusy(false)
    }
  }, [busy, held, refused, replaceText, saveDocument, shown])

  const now = shown && shown.session === session ? held(shown.session) : undefined
  const comparison: ComparedPair | null = shown && now ? {
    left: { label: versionTime(shown.modifiedAt), content: shown.content, path: now.path, otherVersion: true },
    right: { label: `${now.name}, now`, content: now.content, path: now.path },
  } : null
  return {
    versions: listed?.versions ?? [], list, choose,
    comparison, busy, restore, cancel: useCallback(() => setShown(null), []),
  }
}
