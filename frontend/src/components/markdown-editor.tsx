import { useState, useEffect, useRef } from "react"

import { BrowserOpenURL } from "../../wailsjs/runtime/runtime"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { createMarkdownPreview, type MarkdownPreview } from "@/editor/create-editor"
import type { EditorMode } from "@/hooks/use-editor-mode"
import { cn } from "@/lib/utils"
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
  const [state, setState] = useState<"preparing" | "ready" | "failed">("preparing")

  useEffect(() => {
    if (!host.current) return
    let disposed = false
    let preview: MarkdownPreview | null = null

    // Building the preview blocks the main thread, and React runs this effect
    // inside the same frame budget as the commit, so the compositor never got a
    // frame out: recording every painted frame showed nothing between the click
    // and the finished preview fourteen seconds later, with the message flashing
    // for one frame at the end. Two frames hand the browser a paint first - one
    // to schedule, one that runs after it - so the message is what the reader
    // looks at for the whole stall.
    let secondFrame = 0
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => void build())
    })

    async function build() {
      try {
        if (disposed || !host.current) return
        const instance = await createMarkdownPreview(host.current, content)
        if (disposed) {
          void instance.destroy()
          return
        }
        preview = instance
        previewRef.current = instance
        instance.update(latestContentRef.current)
        setState("ready")
      } catch {
        if (!disposed) setState("failed")
      }
    }

    return () => {
      disposed = true
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
      previewRef.current = null
      if (preview) void preview.destroy()
    }
  }, [])

  useEffect(() => {
    previewRef.current?.update(content)
  }, [content])

  if (state === "failed") {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        The formatted view could not be opened. Your text is unchanged - switch to the source view to read and edit it.
      </div>
    )
  }

  // Building the preview blocks the main thread - about seven seconds for a
  // 2.8MB document on a cold start - so nothing can repaint while it runs. This
  // effect is scheduled after paint, which makes this the last thing drawn, and
  // an empty pane for those seconds reads exactly like the failure above. The
  // host stays mounted underneath because Milkdown needs something to attach to.
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {state === "preparing" && (
        <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
          Preparing the formatted view. A long document can take a few seconds, and your text is untouched.
        </div>
      )}
      <div
        ref={host}
        className={cn("milkdown-editor min-h-0 overflow-y-auto", state === "ready" ? "flex-1" : "h-0 overflow-hidden")}
        onClick={openPreviewLink}
      />
    </div>
  )
}
