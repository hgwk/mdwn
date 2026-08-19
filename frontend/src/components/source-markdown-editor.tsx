import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { searchKeymap } from "@codemirror/search"
import { EditorState } from "@codemirror/state"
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
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString())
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
    if (!editor || editor.state.doc.toString() === content) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } })
  }, [content])

  return <div ref={host} className="min-h-0 flex-1 overflow-hidden" />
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
  "&.cm-focused": { outline: "none" },
})
