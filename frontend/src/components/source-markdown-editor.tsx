import { history } from "@codemirror/commands"
import { Compartment, EditorState, type StateEffect } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { useEffect, useId, useRef } from "react"

import { readerAskedToBeInTheDocument } from "@/components/tree-row-focus"
import { recallEditorPosition, rememberEditorPosition } from "@/lib/editor-position"
import { documentLocation, type DocumentLocation } from "@/editor/document-location"
import { markdownWriting } from "@/editor/markdown-writing"
import { scrollSnapshotOf, topVisibleOffset } from "@/lib/editor-viewport"
import { takeHeldTyping } from "@/lib/held-typing"
import { lineSeparatorOf } from "@/lib/line-breaks"
import { useRevealedLines } from "@/hooks/use-revealed-lines"
import { documentText } from "@/editor/file-line-breaks"
import type { WorkspaceEntry } from "@/types"
import { selectionReport } from "@/editor/selection-report"
import { foldWhatIsWrittenFolded } from "@/editor/written-folded"
import { keepDocumentState, showDocument, stateForDocument } from "@/editor/kept-state"
import { loadOutsideMarking, takeTextFromOutside } from "@/editor/outside-text"
import { placeCaret } from "@/editor/placed-caret"
import { readerEdits } from "@/editor/reader-edits"
import { t } from "@/lib/i18n"

interface SourceMarkdownEditorProps {
  /** Which open document this is. Undefined means nothing is remembered, which
      is the honest answer when the app cannot say which document this is. */
  documentSession: number | undefined
  content: string
  onChange: (content: string) => void
  readOnly?: boolean
  /** The file or its folder is read-only, so the text can be typed into but not
      written back. Kept apart from readOnly, which locks the surface while a
      guarded action settles. */
  cannotSave?: boolean
  /** A link the app declines to follow. Silence here read as a broken app. */
  onLinkRefused?: (message: string) => void
  /** Where the document lives, so a picture it names beside itself is found. */
  location?: DocumentLocation
  /** The workspace's documents, offered as a link's target is typed. */
  documents?: readonly WorkspaceEntry[]
}

export function SourceMarkdownEditor({ documentSession, content, onChange, readOnly = false, cannotSave = false, onLinkRefused, location, documents = [] }: SourceMarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const hintId = useId()
  const view = useRef<EditorView | null>(null)
  const lineSeparator = useRef(new Compartment())
  const undoHistory = useRef(new Compartment())
  const interaction = useRef(new Compartment())
  const place = useRef(new Compartment())
  const synchronizingExternalContent = useRef(false)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onLinkRefusedRef = useRef(onLinkRefused)
  onLinkRefusedRef.current = onLinkRefused
  const documentsRef = useRef(documents)
  documentsRef.current = documents
  // Where the top of the pane was, kept up to date while the editor is alive.
  // The cleanup below cannot work this out for itself: a passive effect's cleanup
  // runs after React has already detached the subtree, and a detached pane has no
  // geometry - the measurement came back as the top of the file, which put the
  // reader on line 1 with the caret restored 110 lines further down.
  const topOffset = useRef(0)
  // CodeMirror's own snapshot of where the pane is, which the offset above cannot
  // express inside a soft-wrapped line. Kept beside it, not instead of it: the
  // offset is a number that can be checked, and is what a changed document falls
  // back to.
  const scrollSnapshot = useRef<unknown>(null)
  // A snapshot holds a document position, so an edit above it moves what it
  // points at, and its length has to be recorded at the same moment it is taken.
  // Captured on scroll and on every edit: recording the length later instead
  // would refuse a good snapshot the moment the reader typed after scrolling,
  // which is most of the time.
  const snapshotLength = useRef(0)
  // Which document the text in the editor came from, so a change of document is
  // told apart from a re-render of the same one.
  const lastSession = useRef(documentSession)
  const capture = useRef<() => void>(() => {})
  const rememberSoon = useRef<() => void>(() => {})

  useEffect(() => {
    if (!host.current) return
    void loadOutsideMarking().catch(() => undefined)
    const extensions = [
      // Everything that makes this a Markdown editor and does not change
      // while it lives; what follows is what this component reconfigures.
      markdownWriting(() => onLinkRefusedRef.current, () => documentsRef.current),
      undoHistory.current.of(history()),
      readerEdits,
      place.current.of(location ? documentLocation.of(location) : []),
      lineSeparator.current.of(EditorState.lineSeparator.of(lineSeparatorOf(content))),
      interaction.current.of([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
      // The name identifies the surface; the way out is a description, which
      // is announced after it - and announced on arrival, which is when a
      // reader needs to hear it.
      EditorView.contentAttributes.of({ "aria-label": t("Markdown source"), "aria-describedby": hintId }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !synchronizingExternalContent.current) {
          onChangeRef.current(documentText(update.state))
        }
        // A height that changed, as of what a search opened, moves the text
        // without the pane being scrolled.
        if (update.docChanged || update.geometryChanged) capture.current()
        if (update.docChanged || update.selectionSet) rememberSoon.current()
      }),
      selectionReport,
    ]
    // The document as its tab last had it in front, undo history and folds
    // too. If the file has changed since, the effect below brings that in.
    const kept = stateForDocument(documentSession, content, extensions)
    // It is in front to be read again, wherever its caret was left.
    const { restored, state } = { ...kept, state: kept.state.update({ effects: placeCaret.of(false) }).state }
    const editor = new EditorView({ parent: host.current, state })
    view.current = editor
    const leaveScreen = documentSession === undefined ? undefined : showDocument(documentSession, editor)
    // Only when nothing else holds it. The pane that arrives taking the focus is
    // right when a document was opened and wrong when a control did the opening:
    // measured in the running app on the footer's view switch and on the
    // comparison's Done, the focus came here and the next press of the same key
    // typed a space into a file the reader had not chosen to edit. The formatted
    // preview beside this has always asked first.
    if (readerAskedToBeInTheDocument() || document.activeElement === document.body) editor.focus()
    // A remembered offset is clamped against the document as CodeMirror measured
    // it, not against content.length: a CRLF file is shorter inside the editor
    // than the string it was built from, and an out-of-range selection throws.
    const remembered = documentSession === undefined ? null : recallEditorPosition(documentSession, editor.state.doc.length)
    // Seeded from what was just restored, never from a measurement: nothing has
    // been measured yet at this point, so measuring here answers 0. React invokes
    // this effect twice in development - mount, clean up, mount - and a cleanup
    // that ran before the reader had scrolled once wrote that 0 over the position
    // the first mount had just restored, which the second mount then read back.
    topOffset.current = remembered?.topOffset ?? 0
    scrollSnapshot.current = remembered?.scroll ?? null
    snapshotLength.current = editor.state.doc.length
    if (remembered) {
      // Both routes go through CodeMirror's measure cycle rather than touching
      // scrollTop, which is still clamped to 0 at this point in the view's life.
      // The snapshot is exact, including inside a wrapped line, so it is tried
      // first; the offset puts the line the reader had at the top back at the
      // top, which is all that can be said without one.
      const selection = { anchor: remembered.anchor, head: remembered.head }
      // The top of the document is where a new view already is; aligning its
      // first line there would scroll the space above that line away.
      const byOffset = () => remembered.topOffset ? EditorView.scrollIntoView(remembered.topOffset, { y: "start" }) : []
      try {
        editor.dispatch({
          selection,
          effects: (remembered.scroll as StateEffect<unknown> | null) ?? byOffset(),
        })
      } catch {
        // A snapshot describes a document, and this one no longer describes this
        // one closely enough for CodeMirror to place it. The offset always can.
        editor.dispatch({ selection, effects: byOffset() })
      }
    }
    // Callouts written "[!NOTE]-" and <details> open folded - the first time only. After
    // that the folds come back as the reader left them, with the history.
    if (!restored) foldWhatIsWrittenFolded(editor)
    // The restore scrolls, and that scroll would be recorded like any other. Its
    // measurement comes back a few pixels above the line it just aligned, which
    // is the line before - so the place crept one line up the document on every
    // visit, 209, 208, 207. Until the restore has landed the seeded value is
    // already the truth and nothing needs recording.
    let restoreSettled = remembered === null
    const recordTop = () => {
      if (!restoreSettled) return
      topOffset.current = topVisibleOffset(editor)
      scrollSnapshot.current = scrollSnapshotOf(editor)
      snapshotLength.current = editor.state.doc.length
      rememberSoon.current()
    }
    capture.current = recordTop
    const remember = () => {
      if (documentSession === undefined) return
      const { anchor, head } = editor.state.selection.main
      rememberEditorPosition(documentSession, {
        anchor, head,
        topOffset: topOffset.current,
        scroll: scrollSnapshot.current,
        documentLength: snapshotLength.current,
      })
    }
    // While the document is open too: the app can end without this cleanup.
    let remembering: number | undefined
    rememberSoon.current = () => {
      window.clearTimeout(remembering)
      remembering = window.setTimeout(remember, 400)
    }
    editor.scrollDOM.addEventListener("scroll", recordTop, { passive: true })
    const settle = requestAnimationFrame(() => {
      requestAnimationFrame(() => { restoreSettled = true })
    })

    return () => {
      cancelAnimationFrame(settle)
      editor.scrollDOM.removeEventListener("scroll", recordTop)
      window.clearTimeout(remembering)
      leaveScreen?.()
      // The number cannot change while this editor lives - the editor is keyed on
      // it - so there is no stale value to guard against here.
      if (documentSession !== undefined) keepDocumentState(documentSession, editor.state)
      remember()
      editor.destroy()
      view.current = null
    }
  }, [])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    editor.dispatch({
      effects: interaction.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    })
  }, [readOnly])

  // A rename moves the document without rebuilding its editor.
  const workspacePath = location?.workspacePath
  const documentPath = location?.documentPath
  useEffect(() => {
    view.current?.dispatch({
      effects: place.current.reconfigure(workspacePath && documentPath ? documentLocation.of({ workspacePath, documentPath }) : []),
    })
  }, [workspacePath, documentPath])

  /** This effect is how the app answers "use the version on disk", and how it
      picks up a file that changed on disk. Both once left that replacement
      sitting in the undo history: one reflexive keystroke put the abandoned text back, and
      autosave wrote it over the file the reader had just chosen to keep. Measured
      in the app - a file rewritten outside to "REPLACED FROM OUTSIDE" was gone
      after a single undo, with no prompt and no conflict banner, because the
      resolution had already refreshed the version the save checks against.

      Undo takes back what the reader typed and never what came from outside; where
      that reached their own edits it has nothing to take back. */
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const sourceChanged = documentText(editor.state) !== content
    // A different document is a different source even when it reads the same.
    // This effect used to ask only whether the text had changed, and two
    // documents holding the same text left the previous one's history in place:
    // undo returned the text from before the edit - belonging to the document
    // the reader had left - into the one now in front of them, and autosave
    // wrote it to that file. app.tsx keys the editor per document for this
    // reason and says so; nothing here answered for it, which is why replacing
    // that key with a constant broke no test.
    const documentChanged = lastSession.current !== documentSession
    lastSession.current = documentSession
    if (!sourceChanged && !documentChanged) return
    synchronizingExternalContent.current = true
    try {
      takeTextFromOutside(editor, content, { lineSeparator: lineSeparator.current, undoHistory: undoHistory.current }, documentChanged)
    } finally {
      synchronizingExternalContent.current = false
    }
    // The document belongs in here beside the text. An autosaved edit brings the
    // prop up to the editor's own text while the document is still the same, so
    // the switch that follows carries a prop of equal value - and React does not
    // re-run an effect for an equal string. Without this the guard above never
    // ran on the one case it was written for.
  }, [content, documentSession])

  useRevealedLines(view, location?.documentPath)

  // After the line it was opened at has the caret.
  useEffect(() => { if (view.current) takeHeldTyping(view.current, location?.documentPath) }, [])

  return (
    <>
      {/* hidden, not sr-only: a description is read from a referenced element
          even when it is display:none, while an sr-only one is also in the
          reading order - so this sentence was announced twice, once as the
          editor's description and once as loose text above it in the panel. */}
      {/* The alert strip says this too, in a role=status region, which announces
          once and not again when focus arrives here - and arriving is when it
          matters, because the next thing a reader does is type. It comes before
          the way out for the same reason. */}
      <span id={hintId} hidden>
        {cannotSave ? `${t("This document cannot be saved: it or its folder is read-only.")} ` : ""}
        {t("Press Escape to leave the editor.")}
      </span>
      <div ref={host} className="min-h-0 flex-1 overflow-hidden" />
    </>
  )
}
