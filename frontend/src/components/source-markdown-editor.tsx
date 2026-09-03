import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { syntaxHighlighting } from "@codemirror/language"
import { searchKeymap } from "@codemirror/search"
import { Compartment, EditorState, type StateEffect } from "@codemirror/state"
import { EditorView, highlightSpecialChars, keymap } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { useEffect, useId, useRef } from "react"

import { readerAskedToBeInTheDocument } from "@/components/tree-row-focus"

import { recallEditorPosition, rememberEditorPosition } from "@/lib/editor-position"
import { livePreview } from "@/editor/live-preview"
import { searchPhrases } from "@/editor/search-phrases"
import { inkHighlightStyle, sourceTheme } from "@/editor/source-theme"
import { leaveEditor } from "@/lib/editor-escape"
import { scrollSnapshotOf, topVisibleOffset } from "@/lib/editor-viewport"
import { withLineBreaksOf } from "@/lib/line-breaks"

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
}

export function SourceMarkdownEditor({ documentSession, content, onChange, readOnly = false, cannotSave = false }: SourceMarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const hintId = useId()
  const view = useRef<EditorView | null>(null)
  const lineSeparator = useRef(new Compartment())
  const undoHistory = useRef(new Compartment())
  const interaction = useRef(new Compartment())
  const synchronizingExternalContent = useRef(false)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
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

  useEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: content,
        extensions: [
          markdown({ extensions: [GFM] }),
          // Markdown drawn as what it means, in the surface that still holds the
          // text: every byte stays as typed, and the caret's own line always
          // shows its syntax so what is being written can be read.
          livePreview(),
          undoHistory.current.of(history()),
          syntaxHighlighting(inkHighlightStyle),
          // leaveEditor is last, so the search panel still takes Escape while it
          // is open: closeSearchPanel declines when there is no panel, and the
          // next binding runs.
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab, { key: "Escape", run: leaveEditor }]),
          // A file written on two platforms holds both endings: the dominant one
          // is the separator and the other stays a character inside a line, which
          // keeps the bytes the reader's. The browser draws that newline as an
          // ordinary space, so it was a byte nobody could see in a document whose
          // promise is that every byte stays as typed - and selecting across it
          // dropped it. Zero-width spaces and a stray BOM come out of hiding with
          // it, which a Markdown writer wants to see for the same reason.
          highlightSpecialChars(),
          searchPhrases(),
          EditorState.tabSize.of(2),
          lineSeparator.current.of(EditorState.lineSeparator.of(lineSeparatorOf(content))),
          interaction.current.of([
            EditorState.readOnly.of(readOnly),
            EditorView.editable.of(!readOnly),
          ]),
          // The name identifies the surface; the way out is a description, which
          // is announced after it - and announced on arrival, which is when a
          // reader needs to hear it.
          EditorView.contentAttributes.of({ "aria-label": "Markdown source", "aria-describedby": hintId }),
          EditorView.lineWrapping,
          arrivingTextKeepsTheFilesLineBreaks,
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !synchronizingExternalContent.current) {
              onChangeRef.current(documentText(update.state))
            }
            if (update.docChanged) capture.current()
          }),
          sourceTheme,
        ],
      }),
    })
    view.current = editor
    // Only when nothing else holds it. The pane that arrives taking the focus is
    // right when a document was opened and wrong when a control did the opening:
    // measured in the running app on the footer's view switch and on the
    // comparison's Done, the focus came here and the next press of the same key
    // typed a space into a file the reader had not chosen to edit. The formatted
    // preview beside this has always asked first.
    if (document.activeElement === document.body || readerAskedToBeInTheDocument()) editor.focus()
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
      const byOffset = () => EditorView.scrollIntoView(remembered.topOffset, { y: "start" })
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
    }
    capture.current = recordTop
    editor.scrollDOM.addEventListener("scroll", recordTop, { passive: true })
    const settle = requestAnimationFrame(() => {
      requestAnimationFrame(() => { restoreSettled = true })
    })

    return () => {
      cancelAnimationFrame(settle)
      editor.scrollDOM.removeEventListener("scroll", recordTop)
      const { anchor, head } = editor.state.selection.main
      // The number cannot change while this editor lives - the editor is keyed on
      // it - so there is no stale value to guard against here.
      if (documentSession !== undefined) {
        rememberEditorPosition(documentSession, {
          anchor, head,
          topOffset: topOffset.current,
          scroll: scrollSnapshot.current,
          documentLength: snapshotLength.current,
        })
      }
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

  /** This effect is how the app answers "use the version on disk", and how it
      picks up a file that changed while the tab sat in the background. Both
      replace the whole text, and until now both left that replacement sitting in
      the undo history: one reflexive keystroke put the abandoned text back, and
      autosave wrote it over the file the reader had just chosen to keep. Measured
      in the app - a file rewritten outside to "REPLACED FROM OUTSIDE" was gone
      after a single undo, with no prompt and no conflict banner, because the
      resolution had already refreshed the version the save checks against.

      Undoing across the boundary cannot be made to mean anything either: the
      edits before it applied to text that is no longer here. */
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const nextSeparator = lineSeparatorOf(content)
    const separatorChanged = editor.state.lineBreak !== nextSeparator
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
    if (!sourceChanged && !separatorChanged && !documentChanged) return

    synchronizingExternalContent.current = true
    try {
      if (separatorChanged) {
        editor.dispatch({
          effects: lineSeparator.current.reconfigure(EditorState.lineSeparator.of(nextSeparator)),
        })
      }
      if (documentText(editor.state) !== content) {
        editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } })
      }
      // A line-ending-only replacement can leave CodeMirror's Text value
      // unchanged after the facet is reconfigured, but it is still a new byte
      // source from disk. Undo must not cross that boundary either.
      editor.dispatch({ effects: undoHistory.current.reconfigure([]) })
      editor.dispatch({ effects: undoHistory.current.reconfigure(history()) })
    } finally {
      synchronizingExternalContent.current = false
    }
    // The document belongs in here beside the text. An autosaved edit brings the
    // prop up to the editor's own text while the document is still the same, so
    // the switch that follows carries a prop of equal value - and React does not
    // re-run an effect for an equal string. Without this the guard above never
    // ran on the one case it was written for.
  }, [content, documentSession])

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
        {cannotSave ? "This document cannot be saved: it or its folder is read-only. " : ""}
        Press Escape to leave the editor.
      </span>
      <div ref={host} className="min-h-0 flex-1 overflow-hidden" />
    </>
  )
}

/** Line breaks in pasted text, written the way the rest of the file writes them.
 *
 *  Pinning the separator has a consequence at this end: CodeMirror then splits on
 *  only that string, so the line breaks inside a paste are not line breaks at all.
 *  Measured in the running app, pasting three newline-separated lines into a CRLF
 *  document - the editor showed one line reading "one␤two␤three" with two
 *  special-character placeholders, and the file went from 3 CRLF and no lone
 *  newline to 3 CRLF and 2 lone newlines. Arrow keys, Home and End treated the
 *  three lines as one. The same happens the other way round: a CRLF paste left
 *  stray carriage returns inside a newline file.
 *
 *  Text the reader is inserting is theirs to write the file's way, and no byte
 *  already on disk is touched by this - the fidelity the tests guard is about what
 *  opening and saving do to content that is already there.
 *
 *  Dropped text comes the same way and needed the same conversion: measured in
 *  the running app before this, dropping three newline-separated lines into a
 *  CRLF document put two lone newlines on disk and showed one line of
 *  placeholders, exactly as the paste did.
 */
const arrivingTextKeepsTheFilesLineBreaks = EditorView.domEventHandlers({
  paste(event, view) {
    // A dom event handler runs whether or not the editor is editable, and this
    // pane is made read-only while an unsaved-changes prompt is being resolved.
    // CodeMirror's own paste honours that; taking the paste over had to take
    // that with it, and did not until a test asked.
    if (view.state.readOnly) return false
    const arriving = event.clipboardData?.getData("text/plain")
    const written = arrivingText(arriving, view)
    if (written === null) return false
    event.preventDefault()
    view.dispatch(view.state.replaceSelection(written), { scrollIntoView: true })
    return true
  },
  // The same text arriving by a different door, and it needed a different
  // question. An earlier version of this asked posAtCoords(coords) and bailed on
  // null every time, so it was inert: measured in the running app, a drop at
  // (558, 210) - well inside a content box spanning x 322 to 1154 and y 52 to 759
  // - answered null, because precise resolution fails where there is no character
  // under the point, which is the blank space to the right of a line where people
  // drop. The same coordinates answered 22, the end of the document, when asked
  // for the nearest position instead.
  drop(event, view) {
    if (view.state.readOnly) return false
    const written = arrivingText(event.dataTransfer?.getData("text/plain"), view)
    if (written === null) return false
    // The nearest position, not an exact one: see the note above.
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY }, false)
    // The inserted text as CodeMirror counts it. A line break is one position in
    // a document however many characters the separator takes, so "one\r\ntwo" is
    // 8 characters and 7 positions: computing the caret from the string's own
    // length put it one past the end of the document and the dispatch threw
    // "Selection points outside of document" - silently, inside a dom event
    // handler, so the drop simply did nothing. Paste never met this because
    // replaceSelection works the caret out itself.
    const insert = view.state.toText(written)
    event.preventDefault()
    view.dispatch({
      changes: { from: at, to: at, insert },
      selection: { anchor: at + insert.length },
      scrollIntoView: true,
    })
    return true
  },
})

/** The text to insert, or null when there is nothing to do and the event belongs
    to CodeMirror after all. */
function arrivingText(arriving: string | undefined, view: EditorView): string | null {
  if (!arriving) return null
  const written = withLineBreaksOf(arriving, view.state.lineBreak)
  return written === arriving ? null : written
}

/** CodeMirror splits a document on any of \n, \r\n and \r and rejoins it with
    \n, so a file authored on Windows came back out of the editor with every line
    ending changed. Autosave then wrote that back: opening such a file rewrote it,
    with no edit and no prompt. Pinning the separator to the one the file uses
    makes the round trip exact - CodeMirror then splits on only that string, so any
    other stray carriage return survives as a literal character inside its line -
    and a newline the user types matches the rest of the file. The facet governs
    only how the text is split, so reading it back has to name the separator too:
    Text.toString() always rejoins with \n. */
function documentText(state: EditorState): string {
  return state.doc.sliceString(0, state.doc.length, state.lineBreak)
}

function lineSeparatorOf(content: string): string {
  if (content.includes("\r\n")) return "\r\n"
  if (content.includes("\r")) return "\r"
  return "\n"
}
