import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { searchKeymap } from "@codemirror/search"
import { Compartment, EditorState, type StateEffect } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { tags } from "@lezer/highlight"
import { useEffect, useId, useRef } from "react"

import { recallEditorPosition, rememberEditorPosition } from "@/lib/editor-position"
import { scrollSnapshotOf, topVisibleOffset } from "@/lib/editor-viewport"

interface SourceMarkdownEditorProps {
  /** Which open document this is. Undefined means nothing is remembered, which
      is the honest answer when the app cannot say which document this is. */
  documentSession: number | undefined
  content: string
  onChange: (content: string) => void
  readOnly?: boolean
}

export function SourceMarkdownEditor({ documentSession, content, onChange, readOnly = false }: SourceMarkdownEditorProps) {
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
  const capture = useRef<() => void>(() => {})

  useEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: content,
        extensions: [
          markdown({ extensions: [GFM] }),
          undoHistory.current.of(history()),
          syntaxHighlighting(inkHighlightStyle),
          // leaveEditor is last, so the search panel still takes Escape while it
          // is open: closeSearchPanel declines when there is no panel, and the
          // next binding runs.
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab, { key: "Escape", run: leaveEditor }]),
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
    editor.focus()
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
    if (documentText(editor.state) === content && editor.state.lineBreak === nextSeparator) return

    synchronizingExternalContent.current = true
    try {
      if (editor.state.lineBreak !== nextSeparator) {
        editor.dispatch({
          effects: lineSeparator.current.reconfigure(EditorState.lineSeparator.of(nextSeparator)),
        })
      }
      if (documentText(editor.state) !== content) {
        editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } })
        // The text in the editor is no longer the reader's, so neither is the
        // history behind it. Dropping the history extension and putting it back
        // starts an empty one: reconfiguring is the only way to clear it.
        editor.dispatch({ effects: undoHistory.current.reconfigure([]) })
        editor.dispatch({ effects: undoHistory.current.reconfigure(history()) })
      }
    } finally {
      synchronizingExternalContent.current = false
    }
  }, [content])

  return (
    <>
      <span id={hintId} className="sr-only">Press Escape to leave the editor.</span>
      <div ref={host} className="min-h-0 flex-1 overflow-hidden" />
    </>
  )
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

/** indentWithTab is what a Markdown writer wants from Tab, and it is also a
    keyboard trap: Tab indents and Shift+Tab dedents, so neither moves focus.
    Measured in the app - three presses of Tab put six spaces in the document and
    focus never left the editor, and Escape did nothing, so a reader who arrived
    here by keyboard could reach neither the tab bar above nor the sidebar beside
    it nor the footer below. Escape is the documented way out of a trap like this.

    Where to go is not guessed: the panel holding this editor already names its
    own tab, because that is how the tab and its panel are related for a screen
    reader. If there is no such tab - the editor rendered on its own - Escape
    declines rather than dropping focus onto the body, which is its own dead end. */
function leaveEditor(editor: EditorView): boolean {
  const panel = editor.dom.closest("[role=tabpanel]")
  const labelledBy = panel?.getAttribute("aria-labelledby")
  const tab = labelledBy ? document.getElementById(labelledBy) : null
  if (!tab) return false
  tab.focus()
  return true
}

function lineSeparatorOf(content: string): string {
  if (content.includes("\r\n")) return "\r\n"
  if (content.includes("\r")) return "\r"
  return "\n"
}

/** CodeMirror's stock palette is full of blues and purples. The workspace is
    monotone, so Markdown punctuation recedes and only links carry weight. */
const inkHighlightStyle = HighlightStyle.define([
  { tag: tags.processingInstruction, color: "color-mix(in oklch, var(--muted-foreground) 72%, transparent)" },
  { tag: tags.contentSeparator, color: "var(--muted-foreground)" },
  { tag: tags.meta, color: "var(--muted-foreground)" },
  { tag: tags.url, color: "var(--muted-foreground)" },
  { tag: tags.link, color: "var(--foreground)", textDecoration: "underline", textUnderlineOffset: "3px" },
  { tag: tags.heading, fontWeight: "650" },
  { tag: tags.strong, fontWeight: "650" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
])

const sourceTheme = EditorView.theme({
  "&": { height: "100%", background: "transparent" },
  ".cm-scroller": { overflow: "auto", fontFamily: "var(--font-mono)" },
  ".cm-content": { maxWidth: "52rem", margin: "0 auto", padding: "64px 56px clamp(140px, 42vh, 520px)", fontSize: "0.9rem", lineHeight: "1.7", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0" },
  ".cm-gutters": { display: "none" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklch, var(--foreground) 3%, transparent)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "color-mix(in oklch, var(--foreground) 16%, transparent) !important" },
  ".cm-content:focus-visible": { outline: "1px solid color-mix(in oklch, var(--ring) 55%, transparent)", outlineOffset: "-1px" },
  "&.cm-focused": { outline: "none" },

  // The search panel shipped in CodeMirror's own defaults, which follow nothing:
  // in the dark theme it was a light grey strip with white, black-texted fields
  // at the foot of a near-black window, and matches were highlighted in yellow -
  // a chroma accent in an interface that keeps colour for failures. Same tokens
  // as everything above, and square like the rest of the app.
  ".cm-panels": { backgroundColor: "var(--sidebar)", color: "var(--foreground)", borderColor: "var(--border)" },
  ".cm-panels-bottom": { borderTop: "1px solid var(--border)" },
  ".cm-panel": { padding: "6px 8px", fontFamily: "var(--font-sans)", fontSize: "11px" },
  ".cm-panel.cm-search label": { display: "inline-flex", alignItems: "center", gap: "4px", marginInlineStart: "8px" },
  ".cm-textfield": {
    backgroundColor: "var(--background)", color: "var(--foreground)",
    border: "1px solid var(--border)", borderRadius: "0", padding: "3px 6px", fontSize: "11px",
  },
  ".cm-textfield:focus-visible": { outline: "1px solid color-mix(in oklch, var(--ring) 55%, transparent)", outlineOffset: "-1px" },
  ".cm-textfield::placeholder": { color: "var(--muted-foreground)" },
  ".cm-button": {
    backgroundColor: "transparent", backgroundImage: "none", color: "var(--foreground)",
    border: "1px solid var(--border)", borderRadius: "0", padding: "2px 8px", fontSize: "11px",
  },
  ".cm-button:hover": { backgroundColor: "color-mix(in oklch, var(--foreground) 6%, transparent)" },
  ".cm-panel.cm-search [name=close]": { color: "var(--muted-foreground)", fontSize: "14px", padding: "0 6px" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in oklch, var(--foreground) 14%, transparent)", outline: "none" },
  ".cm-searchMatch-selected": { backgroundColor: "color-mix(in oklch, var(--foreground) 28%, transparent)" },
})
