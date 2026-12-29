import { redo, undo } from "@codemirror/commands"
import { EditorView } from "@codemirror/view"
import { act, cleanup, render } from "@testing-library/react"
import { vi } from "vitest"

import { documentText } from "@/editor/file-line-breaks"
import { forgetHistories } from "@/lib/editor-history"
import { forgetEditorPositions } from "@/lib/editor-position"
import { MixedAsked } from "./mixed-asked.test-support"
import { bindMixedDisk } from "./mixed-backend.test-support"
import { folderOf, marksIn, MixedDisk } from "./mixed-disk.test-support"
import { atLineEnd, otherPrograms, pick, wholeLines } from "./mixed-others.test-support"
import type { Step } from "./mixed-steps.test-support"
import { asking, hadNames, now, Window } from "./mixed-window.test-support"

const editor = () => {
  const content = document.querySelector<HTMLElement>(".cm-content[aria-label='Markdown source']")
  return content && EditorView.findFromDOM(content)
}
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

/** Runs the steps and answers with the first thing that went wrong, or null. */
export async function runMixedUse(steps: readonly Step[], editing: boolean): Promise<string | null> {
  localStorage.clear()
  const disk = new MixedDisk()
  bindMixedDisk(disk)
  const launch = async () => {
    hadNames.clear()
    forgetHistories()
    forgetEditorPositions()
    render(<Window editing={editing} />)
    await act(() => advance(20))
  }
  const front = () => now.workspace.documentsRef.current.find((item) => item.path === now.workspace.activePath)
  /** Marks in a text that are not on the disk, which letting the text go loses. */
  const onlyIn = (text: string) => [...marksIn(text)].filter((mark) => ![...disk.files.values()].some(({ content }) => content.includes(mark)))
  /** The document in front, or now and then the folder beside it, as the tree has them. */
  const entry = (a: number) => {
    const all = (now.workspace.snapshotRef.current?.tree ?? []).flatMap((item) => [item, ...item.children ?? []])
    return a % 4 ? all.find(({ path }) => path === front()?.path) : all.find(({ isDir }) => isDir)
  }
  /** The documents there are to click on, which can be behind the disk. */
  const listed = () => (now.workspace.snapshotRef.current?.tree ?? [])
    .flatMap((item) => [item, ...item.children ?? []]).filter(({ isDir }) => !isDir).map(({ path }) => path).sort()

  const asked = new MixedAsked()
  const gone = (path: string) => () => !now.workspace.documentsRef.current.some((item) => item.path === path)
  const reader: Record<string, (a: number, b: number) => unknown> = {
    type: (a) => {
      const document = front()
      const mark = `r${disk.marks += 1};`
      if (editing) {
        const view = editor()
        if (!view || view.state.readOnly) return
        const line = view.state.doc.line(1 + a % view.state.doc.lines)
        view.dispatch({ changes: { from: line.to, insert: mark }, selection: { anchor: line.to + mark.length }, userEvent: "input.type" })
      } else {
        if (!document) return
        now.workspace.updateDocument(document.path, atLineEnd(document.content, a, mark))
      }
      disk.held.add(mark)
    },
    erase: (a) => {
      const document = front()
      const view = editing ? editor() : null
      if (!document || (editing && (!view || view.state.readOnly))) return
      if (view) {
        const { doc } = view.state
        const { from, to, text } = doc.line(1 + a % doc.lines)
        disk.give(marksIn(text))
        return view.dispatch({ changes: { from, to: Math.min(doc.length, to + 1) }, userEvent: "delete" })
      }
      const lines = wholeLines(document.content)
      disk.give(marksIn(lines.splice(a % lines.length, 1)[0]))
      now.workspace.updateDocument(document.path, lines.join(""))
    },
    undo: () => stepHistory(undo),
    redo: () => stepHistory(redo),
    tab: (a) => { const to = pick(now.workspace.documentsRef.current, a); if (to) now.workspace.activateDocument(to.path) },
    open: (a) => {
      const path = pick(listed(), a)
      if (!path) return
      asked.takenBack(`closing ${path}`)
      void now.workspace.openDocument(path)
    },
    close: (a) => { const it = pick(now.workspace.documentsRef.current, a); if (it) asked.ask(`closing ${it.path}`, /clos/i, now.closed.close(it.path), gone(it.path)) },
    closeAll: () => { const all = now.workspace.documentsRef.current; if (all.length > 1) void now.closed.close(...all.map(({ path }) => path)) },
    reopen: () => void now.closed.reopen(),
    quit: () => asked.ask("quitting", /quit/i, now.workspace.quitApplication(), () => disk.quit),
    folder: () => {
      const to = now.workspace.snapshotRef.current?.path === "/w" ? "/v" : "/w"
      asked.ask(`opening ${to}`, /switching/i, now.workspace.openRecentFolder(to), () => now.workspace.snapshotRef.current?.path === to)
    },
    rename: (a, b) => { const it = entry(a); if (it) asked.ask(`renaming ${it.path}`, /^$/, now.workspace.renameEntry(it.path, `n${b % 3}`, it.identity!)) },
    relocate: (a, b) => {
      const it = entry(a)
      const root = now.workspace.snapshotRef.current
      const folders = root ? [root, ...root.tree.filter(({ isDir }) => isDir)] : []
      const to = pick(folders.filter(({ path }) => path !== it?.path && path !== folderOf(it?.path ?? "")), b)
      if (it && to) asked.ask(`moving ${it.path}`, /^$/, now.workspace.moveEntry(it.path, to.path, it.identity!, to.identity!))
    },
    trash: (a) => { const it = entry(a); if (it) asked.ask(`moving ${it.path} to the Trash`, /Trash/, now.workspace.trashEntry(it.path, it.identity!), gone(it.path)) },
    save: () => { const document = front(); if (document) void now.workspace.saveDocument(document.path) },
    resolve: (a) => {
      const issue = now.workspace.saveIssue
      const mine = issue && now.workspace.documentsRef.current.find((item) => item.path === issue.path)
      if (!issue || !mine || now.workspace.saveIssueBusy) return
      if (issue.kind === "conflict") {
        const keepMine = a % 2 === 0
        disk.give(keepMine
          ? [...marksIn(issue.diskContent ?? "")].filter((mark) => !mine.content.includes(mark))
          : onlyIn(mine.content))
        void now.workspace.resolveConflict(issue.path, keepMine ? "keepMine" : "useDisk")
      } else if (issue.kind === "missing") void now.workspace.restoreDocument(issue.path)
      else if (a % 3) void now.workspace.retryDocument(issue.path)
      else now.workspace.dismissError(issue.path)
    },
    both: (a) => {
      if (!now.both.comparison) now.both.preview()
      else if (a % 5 && !now.both.busy) {
        // One edit more, which undo takes out again; nothing else from outside is.
        for (const mark of marksIn(now.both.comparison.right.content)) undoable.add(mark)
        void now.both.keep()
      }
      else now.both.cancel()
    },
    recover: (a) => {
      const { offer, restore, discard, later } = now.recovered
      if (!offer || offer.busy) return
      if (a % 4 === 0) return later()
      if (a % 4 === 1) {
        const copy = disk.copies.get(offer.id)
        disk.give(onlyIn(copy?.content ?? ""))
        return void discard()
      }
      void restore()
    },
  }
  const undoable = new Set<string>()
  const stepHistory = (command: typeof undo) => {
    const view = editor()
    if (!view || view.state.readOnly) return
    const before = marksIn(view.state.doc.toString())
    command(view)
    const after = marksIn(view.state.doc.toString())
    const gone = [...before].filter((mark) => !after.has(mark))
    const others = command === undo ? gone.filter((mark) => mark.startsWith("o") && !undoable.has(mark)) : []
    if (others.length) disk.problems.push(`undo took ${others.join(" ")} out, which the reader never wrote`)
    disk.give(gone)
    for (const mark of after) if (!before.has(mark) && mark.startsWith("r")) disk.held.add(mark)
  }
  const others = otherPrograms(disk)
  /** Both at once in the document in front, the other program on a line of its own. */
  const clash = (a: number, b: number) => {
    const path = front()?.path
    reader.type(a, b)
    if (path) others.beside(disk.reachable().indexOf(path), a + 1 + b % 4)
  }
  /** The drive stops answering with a name being changed on it, and the reader writes on. */
  const midway = (a: number, b: number) => {
    disk.hang()
    reader[b % 2 ? "rename" : "relocate"](a, b)
    // Once it is under way: before that, a key is saved ahead of it. Not into an
    // editor whose document has just been closed: act draws that only at its end.
    const typedInto = front()?.path
    setTimeout(() => { if (front()?.path === typedInto && !disk.quit && !now.workspace.unsavedAction && !now.workspace.resolvingUnsaved) reader.type(a, b) }, 30)
  }
  /** What the window is waiting for an answer to, the way out of it that keeps most first. */
  const question = (b: number) => {
    if (now.recovered.offer) return "recover"
    return now.both.comparison || (now.both.offer === "ready" && b % 4) ? "both" : "resolve"
  }
  const answerGuard = (a: number) => {
    const { unsavedAction, documentsRef, sessionIdForPath, resolveUnsavedAction } = now.workspace
    if (!unsavedAction) return
    if (unsavedAction.waiting) {
      // Waited on, now and then, rather than called off.
      if (a % 3 === 0 || unsavedAction.waiting === "under way") return
      asked.answered(unsavedAction.title, "cancel")
      return void resolveUnsavedAction("cancel")
    }
    // Its buttons are off while an answer is being carried out.
    if (now.workspace.resolvingUnsaved) return
    const choice = (["save", "discard", "cancel"] as const)[a % 3]
    if (choice === "discard") for (const { path, content } of documentsRef.current) {
      if (asking.sessions.has(sessionIdForPath(path))) disk.give([...onlyIn(content), ...[...marksIn(content)].filter((mark) => mark[0] === "r")])
    }
    asked.answered(unsavedAction.title, choice)
    void resolveUnsavedAction(choice)
  }
  const missing = () => disk.notStored().filter((mark) =>
    !now.workspace.documentsRef.current.some(({ content }) => content.includes(mark)))
  /** Everything answered and every timer run, with nothing in the disk's way. */
  const settled = async (): Promise<string | null> => {
    disk.slow = 0
    disk.failing = null
    disk.away = null
    disk.answer()
    // What was asked for behind others waits its turn, and each can raise a question.
    for (let round = 0; round < 4 || (now.workspace.unsavedAction && round < 20); round += 1) {
      await act(async () => { if (now.workspace.unsavedAction) { asked.answered(now.workspace.unsavedAction.title, "cancel"); await now.workspace.resolveUnsavedAction("cancel") } await advance(2600) })
      await act(async () => { window.dispatchEvent(new Event("focus")); await advance(2600) })
    }
    if (disk.quit) return null
    const { documentsRef, hasSaveIssue, isGone, resolvingUnsaved, saveStateForPath } = now.workspace
    if (resolvingUnsaved) return "the window stayed locked"
    if (asked.waiting().length) return `${asked.waiting()[0]} never came to an end`
    const lost = missing()
    if (lost.length) return `nowhere: ${lost.join(" ")}`
    for (const { path, content, dirty } of documentsRef.current) {
      if (dirty && !hasSaveIssue(path)) return `${path} is unsaved and nothing says so (${saveStateForPath(path)})`
      if ((dirty || isGone(path)) && ![...disk.copies.values()].some((copy) => copy.path === path && copy.content === content)) return `${path} is ${dirty ? "unsaved" : "gone"} without a recovery copy`
      if (!dirty && !isGone(path) && !hasSaveIssue(path) && disk.files.get(path)?.content !== content) return `${path} says saved and is not what is on disk`
    }
    const view = editing ? editor() : null
    if (view && documentText(view.state) !== front()?.content) return "the editor shows something else than the document"
    return null
  }
  const over = async (why: string) => {
    const lost = why === "quit" ? disk.notStored() : []
    if (lost.length) return `quitting lost ${lost.join(" ")}`
    await act(async () => { cleanup() })
    // Nothing of the run that ended goes on in the next one.
    vi.clearAllTimers()
    disk.restart()
    asked.forget()
    await launch()
    return null
  }

  /** Long enough for anything typed to have reached a file or a copy. */
  const endure = async () => {
    if (!disk.isStuck) return null
    // Drawn as it goes, as a window is: act draws nothing until its end.
    for (let spent = 0; spent < 8000; spent += 500) await act(() => advance(500))
    const lost = disk.notStored()
    if (lost.length) return `in no file and no copy, with a drive that does not answer: ${lost.join(" ")}`
    return now.workspace.resolvingUnsaved && !now.workspace.unsavedAction?.waiting ? "the window is locked with nothing under way but waiting" : null
  }

  const take = async ({ does, a, b, wait, early }: Step): Promise<string | null> => {
    if (does === "settle" || does === "crash") {
      const wrong = await settled()
      if (disk.quit) return over("quit")
      return wrong ?? (does === "crash" ? over("crash") : null)
    }
    if (does === "endure") return endure()
    if (does === "cut") {
      // Ended with work under way: what had reached no disk goes with it.
      for (const mark of disk.notStored()) disk.held.delete(mark)
      return over("crash")
    }
    const step = () => {
      if (does === "guard" || (does === "answer" && now.workspace.unsavedAction)) return answerGuard(a)
      if (others[does]) return others[does](a, b)
      // The window takes nothing from the reader while it asks or works.
      if (now.workspace.unsavedAction || now.workspace.resolvingUnsaved) return
      if (does === "clash") return clash(a, b)
      if (does === "midway") return midway(a, b)
      return reader[does === "answer" ? question(b) : does](a, b)
    }
    // Early is before the window has drawn what has just happened.
    await act(async () => { if (early) await advance(25); step() })
    await act(() => advance(wait))
    const open = now.workspace.documentsRef.current.map(({ path }) => path)
    if (new Set(open).size < open.length) return `one path open twice: ${open.join(" ")}`
    if (disk.quit) return over("quit")
    const { error, actionError, operationAlert, unsavedAction } = now.workspace
    // Much ends at once when a drive answers again, and there is one strip to say it in.
    return asked.wrong(disk.hasHung ? ["not looked at"] : [error, actionError, operationAlert, unsavedAction && "a question"])
  }
  try {
    localStorage.setItem("mdwn.recent-workspace", "/w")
    await launch()
    await act(async () => { await now.workspace.openDocument("/w/a.md"); await now.workspace.openDocument("/w/b.md") })
    for (const [index, step] of [...steps, { does: "settle", a: 0, b: 0, wait: 0 }].entries()) {
      const wrong = await take(step)
      if (wrong || disk.problems.length) return `step ${index} (${step.does}): ${wrong ?? disk.problems[0]}`
    }
    return null
  } finally {
    await act(async () => { cleanup() })
    vi.clearAllTimers()
  }
}
