import { type Editor, editorViewCtx } from "@milkdown/kit/core"
import { replaceAll } from "@milkdown/kit/utils"
import { useEffect, useRef } from "react"

import { createMarkdownEditor } from "@/editor/create-editor"
import type { EditorMode } from "@/hooks/use-editor-mode"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

import "@milkdown/kit/prose/view/style/prosemirror.css"

interface MarkdownEditorProps {
  content: string
  onChange: (content: string) => void
  mode: EditorMode
}

export function MarkdownEditor({ content, onChange, mode }: MarkdownEditorProps) {
  if (mode === "source") return <SourceMarkdownEditor content={content} onChange={onChange} />
  return <FormattedMarkdownEditor content={content} onChange={onChange} />
}

function FormattedMarkdownEditor({ content, onChange }: Omit<MarkdownEditorProps, "mode">) {
  const host = useRef<HTMLDivElement>(null)
  const editorRef = useRef<Editor | null>(null)
  const shownRef = useRef(content)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!host.current) return
    let disposed = false
    let editor: Editor | null = null

    void createMarkdownEditor(host.current, content, (markdown) => {
      shownRef.current = markdown
      onChangeRef.current(markdown)
    })
      .then((instance) => {
        if (disposed) {
          void instance.destroy()
          return
        }
        editor = instance
        editorRef.current = instance
        instance.action((ctx) => ctx.get(editorViewCtx).focus())
      })

    return () => {
      disposed = true
      editorRef.current = null
      if (editor) void editor.destroy()
    }
  }, [])

  // Content can be replaced from outside the editor - resolving a save
  // conflict in favour of the file on disk is the case that matters. Without
  // this the stale buffer stays on screen and the next keystroke writes it
  // straight back over the file.
  useEffect(() => {
    if (content === shownRef.current) return
    shownRef.current = content
    editorRef.current?.action(replaceAll(content))
  }, [content])

  return <div ref={host} className="milkdown-editor min-h-0 flex-1 overflow-y-auto" />
}
