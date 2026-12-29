import { useEffect, useRef, useState } from "react"

import { AnswerCommand, CommandDocumentClosed, TakeCommands } from "../../wailsjs/go/main/App"
import type { control } from "../../wailsjs/go/models"
import { EventsOn } from "../../wailsjs/runtime/runtime"
import type { ComparedPair } from "@/editor/create-comparison"
import type { AgentNote } from "@/hooks/use-agent-notes"
import type { ComparedFile } from "@/hooks/use-document-comparison"
import type { useWorkspace } from "@/hooks/use-workspace"
import { frontEditor, selectionInComparison, selectionInFront } from "@/lib/front-editor"
import type { DocumentSaveIssueKind } from "@/lib/document-save-issue"
import { PATIENCE_MS, whenReaderPauses } from "@/lib/reader-typing"
import { requestRevealLine } from "@/lib/reveal-line"

type Workspace = Pick<ReturnType<typeof useWorkspace>,
  "snapshot" | "snapshotRef" | "documents" | "documentsRef" | "activePath" | "sessionIdForPath" | "saveStateForPath" | "saveProblemForPath"
  | "openFile" | "beginOpening" | "openRecentFolder" | "recentFolders" | "passThroughFolder" | "rememberFolder">
interface Comparison {
  /** What is side by side now, whatever put it there. */
  comparison: ComparedPair | null
  compareFiles: (left: ComparedFile, right: ComparedFile) => void
  stopComparing: () => void
}
/** The fields alone: the generated classes carry a method nothing here calls. */
type Answer = Omit<control.Answer, "state" | "selection" | "convertValues"> & {
  state?: Omit<control.State, "convertValues">
  selection?: control.SelectionText
}

/** The words an agent reads, which do not change when the footer's do. */
const saveWords: Record<ReturnType<Workspace["saveStateForPath"]>, string> = {
  "Saved": "saved", "Edited": "edited", "Saving…": "saving", "Save failed": "failed", "Not on disk": "missing",
}

/** Why a save is stopped, likewise. */
const problemWords: Record<DocumentSaveIssueKind, string> = {
  conflict: "changed-on-disk", missing: "file-gone", "read-only": "read-only", locked: "open-elsewhere", generic: "other",
  "workspace-unavailable": "folder-unavailable", "workspace-missing": "folder-unavailable",
  "parent-missing": "folder-unavailable", "workspace-replaced": "folder-unavailable",
}

/**
 * Answers the mdwn command: opens what it names, and says what is in front.
 *
 * What the window shows is read when it is asked for and not before. Telling
 * the backend of every caret move would be work on every key pressed, for an
 * answer nobody may ever want.
 */
export function useCliCommands(workspace: Workspace, comparison: Comparison, keepNote: (session: number, note: AgentNote) => void) {
  const latest = useRef(workspace)
  latest.current = workspace
  const compared = useRef(comparison)
  compared.current = comparison
  const { documents, activePath } = workspace
  const folder = workspace.snapshot?.path
  const [reveal, setReveal] = useState<{ path: string; line: number } | null>(null)
  /** Commands waiting for a tab to close, by the session it is: a renamed
      document is still the one being waited on, under the path it has now. */
  const waiting = useRef(new Map<number, { session: number; path: string }>())
  /** The folder a document waited on took the reader away from, and the one it
      took them to, until they go anywhere themselves. */
  const away = useRef<{ from: string; to: string } | null>(null)

  const tellClosed = async () => {
    const { documentsRef, sessionIdForPath, snapshotRef, openRecentFolder, rememberFolder } = latest.current
    if (!waiting.current.size) return
    const told: Promise<boolean>[] = []
    const open = new Map(documentsRef.current.map(({ path }) => [sessionIdForPath(path), path]))
    for (const [id, waited] of waiting.current) {
      const path = open.get(waited.session)
      if (path !== undefined) {
        waited.path = path
        continue
      }
      waiting.current.delete(id)
      told.push(CommandDocumentClosed(id, waited.path))
    }
    if (!told.length) return
    const stillWaitedOn = (await Promise.all(told)).includes(true)
    if (waiting.current.size || !away.current || snapshotRef.current?.path !== away.current.to) return
    // The command was ended meanwhile, as with Ctrl+C, and the reader has opened
    // something else here since.
    if (!stillWaitedOn && documentsRef.current.length) {
      rememberFolder(away.current.to)
      away.current = null
      return
    }
    // Not worth a question about saving: the reader asked for none of this.
    if (documentsRef.current.some((document) => document.dirty)) return
    void openRecentFolder(away.current.from)
  }

  useEffect(() => {
    if (away.current && folder !== away.current.to) away.current = null
  }, [folder])

  useEffect(() => {
    const answers: Record<string, (asked: control.Asked) => Answer | Promise<Answer>> = {
      current: () => ({ state: currentState(latest.current, compared.current.comparison) }),
      selection: () => ({ selection: currentSelection(latest.current, compared.current.comparison) }),
      open: async ({ id, path = "", isDir, line = 0, wait, note, from: sender = "" }) => {
        compared.current.stopComparing()
        if (isDir) return openFolder(latest.current, path)
        const before = latest.current.snapshotRef.current?.path
        // Taken there by an earlier command, the reader's own folder is further back.
        const from = away.current?.to === before ? away.current?.from : before
        const known = latest.current.recentFolders
        const opened = await latest.current.openFile(path)
        if (opened.path === undefined) return { failure: opened.failure }
        const to = latest.current.snapshotRef.current?.path
        if (wait && from && to && from !== to) {
          away.current = { from, to }
          if (to !== before) latest.current.passThroughFolder(from, known.includes(to) ? undefined : to)
        }
        const session = latest.current.sessionIdForPath(opened.path)
        if (wait && session !== undefined) waiting.current.set(id, { session, path: opened.path })
        if (note && session !== undefined) keepNote(session, { text: note, from: sender })
        if (line <= 0) return { path: opened.path }
        const text = latest.current.documentsRef.current.find((document) => document.path === opened.path)?.content
        const at = text === undefined ? line : Math.min(line, text.split(/\r\n?|\n/).length)
        setReveal({ path: opened.path, line: at })
        return { path: opened.path, line: at }
      },
      diff: ({ texts }) => {
        const [left, right] = texts ?? []
        if (!left || !right) return { failure: "there are not two documents to compare" }
        compared.current.compareFiles(left, right)
        return {}
      },
    }
    const take = async () => {
      for (const asked of await TakeCommands()) {
        // Not one after another: an open can wait on the reader's answer, and
        // asking what is in front must not wait with it.
        void Promise.resolve()
          .then(() => answers[asked.command](asked))
          .catch((cause): Answer => ({ failure: String(cause) }))
          .then((answer) => AnswerCommand(asked.id, answer as control.Answer))
          // Closed before the command was told it had opened.
          .then(tellClosed)
      }
    }
    const stopListening = EventsOn("mdwn:cli-request", () => void take())
    // Asked while the window was still starting.
    void take()
    return stopListening
  }, [])

  useEffect(() => void tellClosed(), [documents])

  // Run after the editor's own effects, being outside it, so the editor of a
  // document that has just arrived is there to be told.
  useEffect(() => {
    if (!reveal || activePath !== reveal.path || !documents.some((document) => document.path === reveal.path)) return
    // Not from under the words being typed in it.
    return whenReaderPauses(() => {
      setReveal(null)
      // Past the end is the end: the file may have been shortened since.
      requestRevealLine(Math.min(reveal.line, frontEditor()?.state.doc.lines ?? reveal.line))
    })
  }, [reveal, activePath, documents])
}

async function openFolder(workspace: Workspace, path: string): Promise<Answer> {
  const { snapshotRef, beginOpening, openRecentFolder } = workspace
  if (snapshotRef.current?.path !== path) {
    const opening = beginOpening(path, false)
    try {
      await opening.readerPaused(Date.now() + PATIENCE_MS)
    } catch (cause) {
      return { failure: (cause as Error).message }
    }
    opening.ended()
    await openRecentFolder(path)
  }
  return snapshotRef.current?.path === path
    ? { path }
    : { failure: "the folder was not opened; the MDWN window may say why" }
}

function currentState(
  { snapshotRef, documentsRef, activePath, saveStateForPath, saveProblemForPath }: Workspace, comparison: ComparedPair | null,
): Answer["state"] {
  const front = documentsRef.current.find((document) => document.path === activePath)
  const selected = front ? selectionInFront() : null
  return {
    running: true,
    workspace: snapshotRef.current?.path ?? "",
    document: front?.path ?? "",
    ...(comparison ? { comparing: [comparison.left.path, comparison.right.path] } : {}),
    line: selected?.caretLine ?? 0,
    selectionStart: selected?.text ? selected.startLine : 0,
    selectionEnd: selected?.text ? selected.endLine : 0,
    tabs: documentsRef.current.map(({ path }) => {
      const tab = { path, active: path === front?.path, save: saveWords[saveStateForPath(path)] }
      const problem = saveProblemForPath(path)
      // Stopped still, once the reader has put the message about it away.
      return problem && tab.save !== "missing" ? { ...tab, save: "failed", problem: problemWords[problem] } : tab
    }),
  }
}

function currentSelection(
  { documentsRef, activePath, saveStateForPath }: Workspace, comparison: ComparedPair | null,
): Answer["selection"] {
  const compared = comparison && selectionInComparison()
  const side = compared && (compared.side === 0 ? comparison.left : comparison.right)
  const path = comparison ? side?.path : activePath
  const selected = compared ?? selectionInFront()
  const open = documentsRef.current.find((document) => document.path === path)
  // In a comparison the document may be one that is not open.
  if (!path || !selected?.text || !(open || comparison)) return undefined
  const { startLine, endLine, text } = selected
  return {
    path, startLine, endLine, text, unsaved: open !== undefined && (open.dirty || saveStateForPath(path) !== "Saved"),
    ...(side?.otherVersion ? { otherVersion: true } : {}),
  }
}
