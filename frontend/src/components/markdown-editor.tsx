import { useEffect, useRef } from "react"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { createMarkdownPreview, type MarkdownPreview } from "@/editor/create-editor"
import type { EditorMode } from "@/hooks/use-editor-mode"

import "@milkdown/kit/prose/view/style/prosemirror.css"

interface MarkdownEditorProps {
  content: string
  onChange: (content: string) => void
  mode: EditorMode
}

export function MarkdownEditor({ content, onChange, mode }: MarkdownEditorProps) {
  if (mode === "source") return <SourceMarkdownEditor content={content} onChange={onChange} />
  return <FormattedMarkdownPreview content={content} />
}

/**
 * Formatted mode is intentionally read-only. Milkdown normalizes Markdown
 * when serializing, while CodeMirror keeps the literal file bytes. Editing is
 * therefore confined to source mode and this component only mirrors content.
 */
function FormattedMarkdownPreview({ content }: Pick<MarkdownEditorProps, "content">) {
  const host = useRef<HTMLDivElement>(null)
  const previewRef = useRef<MarkdownPreview | null>(null)
  const latestContentRef = useRef(content)
  latestContentRef.current = content

  useEffect(() => {
    if (!host.current) return
    let disposed = false
    let preview: MarkdownPreview | null = null

    void createMarkdownPreview(host.current, content).then((instance) => {
      if (disposed) {
        void instance.destroy()
        return
      }

      preview = instance
      previewRef.current = instance
      instance.update(latestContentRef.current)
    })

    return () => {
      disposed = true
      previewRef.current = null
      if (preview) void preview.destroy()
    }
  }, [])

  useEffect(() => {
    previewRef.current?.update(content)
  }, [content])

  return <div ref={host} className="milkdown-editor min-h-0 flex-1 overflow-y-auto" />
}
