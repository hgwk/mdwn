import { type Editor, editorViewCtx } from "@milkdown/kit/core"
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
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!host.current) return
    let disposed = false
    let editor: Editor | null = null

    void createMarkdownEditor(host.current, content, (markdown) => onChangeRef.current(markdown))
      .then((instance) => {
        if (disposed) {
          void instance.destroy()
          return
        }
        editor = instance
        instance.action((ctx) => ctx.get(editorViewCtx).focus())
      })

    return () => {
      disposed = true
      if (editor) void editor.destroy()
    }
  }, [])

  return <div ref={host} className="milkdown-editor min-h-0 flex-1 overflow-y-auto" />
}
