import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { searchKeymap } from "@codemirror/search"
import { Compartment, EditorState } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { tags } from "@lezer/highlight"
import { useEffect, useRef } from "react"

interface SourceMarkdownEditorProps {
  content: string
  onChange: (content: string) => void
}

export function SourceMarkdownEditor({ content, onChange }: SourceMarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const lineSeparator = useRef(new Compartment())
  const synchronizingExternalContent = useRef(false)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: content,
        extensions: [
          markdown({ extensions: [GFM] }),
          history(),
          syntaxHighlighting(inkHighlightStyle),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          EditorState.tabSize.of(2),
          lineSeparator.current.of(EditorState.lineSeparator.of(lineSeparatorOf(content))),
          EditorView.contentAttributes.of({ "aria-label": "Markdown source" }),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !synchronizingExternalContent.current) {
              onChangeRef.current(documentText(update.state))
            }
          }),
          sourceTheme,
        ],
      }),
    })
    view.current = editor
    editor.focus()
    return () => {
      editor.destroy()
      view.current = null
    }
  }, [])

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
      }
    } finally {
      synchronizingExternalContent.current = false
    }
  }, [content])

  return <div ref={host} className="min-h-0 flex-1 overflow-hidden" />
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
})
