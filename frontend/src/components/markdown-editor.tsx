import { useState, useEffect, useRef } from "react"

import { BrowserOpenURL } from "../../wailsjs/runtime/runtime"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { createMarkdownPreview, type MarkdownPreview } from "@/editor/create-editor"
import type { EditorMode } from "@/hooks/use-editor-mode"
import {
  decodeMarkdownFragment,
  isLocalMarkdownHref,
  OPEN_MARKDOWN_LINK_EVENT,
  scrollMarkdownFragment,
  type OpenMarkdownLinkDetail,
} from "@/lib/markdown-link"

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

/** A WebView follows an anchor in place, so a link inside a document used to
    replace the whole app with that page: no back button on the native window,
    every open document gone, and the edits still only in memory with them - and
    since nothing was closing, the quit guard never ran. Links belong to the
    reader's browser, and only the schemes a document has any business carrying:
    anything else is refused rather than handed to the operating system. */
const openableSchemes = ["http:", "https:", "mailto:"]

function openPreviewLink(event: React.MouseEvent<HTMLDivElement>) {
  const anchor = event.target instanceof Element ? event.target.closest("a") : null
  if (!anchor) return
  event.preventDefault()
  const href = anchor.getAttribute("href")
  if (!href) return

  if (href.startsWith("#")) {
    const fragment = decodeMarkdownFragment(href.slice(1))
    if (fragment) scrollMarkdownFragment(event.currentTarget, fragment)
    return
  }
  if (isLocalMarkdownHref(href)) {
    window.dispatchEvent(new CustomEvent<OpenMarkdownLinkDetail>(OPEN_MARKDOWN_LINK_EVENT, {
      detail: { href },
    }))
    return
  }

  let url: URL
  try {
    url = new URL(href)
  } catch {
    return
  }
  if (openableSchemes.includes(url.protocol)) BrowserOpenURL(url.href)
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
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!host.current) return
    let disposed = false
    let preview: MarkdownPreview | null = null

    // Without this, a preview that fails to start leaves an empty pane and an
    // unhandled rejection: the document looks like it lost its text. The source
    // view still holds it, so say what happened and point there.
    void (async () => {
      try {
        const instance = await createMarkdownPreview(host.current!, content)
        if (disposed) {
          void instance.destroy()
          return
        }
        preview = instance
        previewRef.current = instance
        instance.update(latestContentRef.current)
      } catch {
        if (!disposed) setFailed(true)
      }
    })()

    return () => {
      disposed = true
      previewRef.current = null
      if (preview) void preview.destroy()
    }
  }, [])

  useEffect(() => {
    previewRef.current?.update(content)
  }, [content])

  if (failed) {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        The formatted view could not be opened. Your text is unchanged - switch to the source view to read and edit it.
      </div>
    )
  }

  return <div ref={host} className="milkdown-editor min-h-0 flex-1 overflow-y-auto" onClick={openPreviewLink} />
}
