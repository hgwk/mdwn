import { useCallback, useEffect, useRef, useState } from "react"

import { AgentReference, SendReference, TerminalPanes } from "../../wailsjs/go/main/App"
import type { terminal } from "../../wailsjs/go/models"
import { ClipboardSetText } from "../../wailsjs/runtime/runtime"
import type { useWorkspace } from "@/hooks/use-workspace"
import { onReference } from "@/lib/copy-reference"
import { shortenName } from "@/lib/display-name"
import { selectedLines } from "@/lib/front-editor"
import { displayErrorMessage } from "@/lib/go-error-message"
import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

type Workspace = Pick<ReturnType<typeof useWorkspace>, "activePath" | "saveDocument" | "reportActionError">

/** Long enough to read, and gone before it is in the way. */
const NOTICE_MS = 8000
const whole = { first: 0, last: 0 }

/**
 * Hands an agent the document in front, and the lines selected in it, as a
 * reference: copied, or typed into a terminal pane where the agent is waiting.
 *
 * An agent reads the file on disk, so the document is saved first and the lines
 * are counted after. One that cannot be saved has no reference: its line
 * numbers would lead to other text.
 */
export function useAgentReference(workspace: Workspace, showPanes: () => void) {
  const latest = useRef({ workspace, showPanes })
  latest.current = { workspace, showPanes }
  const [panes, setPanes] = useState<terminal.Pane[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const waiting = useRef<{ path: string; first: number; last: number } | null>(null)
  const lastPane = useRef("")
  const busy = useRef(false)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const attempt = useCallback(async (action: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    setNotice(null)
    try {
      await action()
    } catch (cause) {
      // A Go refusal arrives as part of a sentence.
      const why = displayErrorMessage(cause)
      latest.current.workspace.reportActionError(why.charAt(0).toUpperCase() + why.slice(1))
    } finally {
      busy.current = false
    }
  }, [])

  const onDisk = useCallback(async (path: string) => {
    if (await latest.current.workspace.saveDocument(path)) return
    throw new Error(t("“{name}” has changes that are not on disk, so a reference would lead to other text. Save it first.", { name: shortenName(pathName(path)) }))
  }, [])

  const put = useCallback(async (path: string, { first, last } = whole) => {
    const reference = await AgentReference(path, first, last)
    if (!await ClipboardSetText(reference)) throw new Error(t("The reference could not be copied."))
    return reference
  }, [])

  /** The document in front and its selected lines, once they are on disk. */
  const selection = useCallback(async () => {
    const path = latest.current.workspace.activePath
    if (!path) return null
    await onDisk(path)
    return { path, ...(latest.current.workspace.activePath === path && selectedLines() || whole) }
  }, [onDisk])

  const copySelection = useCallback(() => void attempt(async () => {
    const chosen = await selection()
    if (chosen) await put(chosen.path, chosen)
  }), [attempt, put, selection])

  const choosePane = useCallback(async (chosen: { path: string; first: number; last: number }) => {
    const open = await TerminalPanes()
    if (!open.length) {
      setNotice(t("No open rex or tmux pane was found, so the reference was copied instead: {reference}", { reference: await put(chosen.path, chosen) }))
      return
    }
    // The one sent to before is most likely the one meant again.
    const again = open.findIndex((pane) => pane.id === lastPane.current)
    setPanes(again > 0 ? [open[again], ...open.filter((pane) => pane !== open[again])] : open)
    waiting.current = chosen
    latest.current.showPanes()
  }, [put])

  const send = useCallback(() => void attempt(async () => {
    const chosen = await selection()
    if (chosen) await choosePane(chosen)
  }), [attempt, choosePane, selection])

  // From a tab's or a row's menu, which is about the whole of what it names.
  useEffect(() => onReference({
    copy: (path) => void attempt(async () => {
      await onDisk(path)
      await put(path)
    }),
    send: (path) => void attempt(async () => {
      await onDisk(path)
      await choosePane({ path, ...whole })
    }),
  }), [attempt, choosePane, onDisk, put])

  const sendTo = useCallback((pane: terminal.Pane, note = "") => void attempt(async () => {
    const chosen = waiting.current
    if (!chosen) return
    await SendReference(pane.program, pane.id, chosen.path, chosen.first, chosen.last, note)
    lastPane.current = pane.id
    setNotice(t(note.trim()
      ? "The reference and your note are on the input line of “{pane}” ({place}). Press Return there to send it."
      : "The reference is on the input line of “{pane}” ({place}). Press Return there to send it.",
    { pane: shortenName(pane.title), place: `${pane.program} · ${pane.place}` }))
  }), [attempt])

  return { panes, notice, dismissNotice: () => setNotice(null), copySelection, send, sendTo }
}
