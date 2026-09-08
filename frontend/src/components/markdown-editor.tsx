import { useState, useEffect, useRef } from "react"

import { BrowserOpenURL } from "../../wailsjs/runtime/runtime"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { recallPreviewPosition, rememberPreviewPosition } from "@/lib/preview-position"
import { createMarkdownPreview, type MarkdownPreview } from "@/editor/create-editor"
import { PREVIEW_BLOCK_SELECTOR, PREVIEW_DOCUMENT_CLASS, PREVIEW_PANE_CLASS } from "@/editor/preview-markup"
import { shortenName } from "@/lib/display-name"
import { DOCUMENT_HREF, htmlForSelection, markdownForSelection } from "@/lib/preview-copy"
import type { EditorMode } from "@/hooks/use-editor-mode"
import { cn } from "@/lib/utils"
import {
  decodeMarkdownFragment,
  isLocalMarkdownHref,
  OPEN_MARKDOWN_LINK_EVENT,
  readerAskedForAFragment,
  refusedLinkMessage,
  scrollMarkdownFragment,
  type OpenMarkdownLinkDetail,
} from "@/lib/markdown-link"


interface MarkdownEditorProps {
  documentSession: number | undefined
  /** Reading turns into writing on a double-click, which is what a reader does to
      text they want to change. The preview is read-only on purpose - a renderer
      normalises Markdown when it serialises - so the way to edit is to leave it,
      and that should not require finding a control in the footer first. */
  onEdit?: () => void
  content: string
  onChange: (content: string) => void
  mode: EditorMode
  readOnly?: boolean
  cannotSave?: boolean
  /** A link the app declines to follow. Silence here read as a broken app. */
  onLinkRefused?: (message: string) => void
}

// The measured 2.8MB fixture held WebKit's main thread for several seconds.
// Keep a conservative ceiling below that known failure point. Source mode is
// the fallback every message here points at, and it is far cheaper - but not
// free: CodeMirror parses Markdown to highlight it, and a 40 KB document of
// 20,000 nested emphasis markers overflowed its stack, which is why the pane
// has an error boundary of its own.
export const MAX_FORMATTED_PREVIEW_BYTES = 512 * 1024
const formattedPreviewLimitLabel = `${MAX_FORMATTED_PREVIEW_BYTES / 1024} KB`

function formattedPreviewIsTooLarge(content: string) {
  // Every UTF-16 code unit occupies at least one UTF-8 byte. This fast path
  // rejects very large files without allocating an equally large encoded copy.
  return content.length > MAX_FORMATTED_PREVIEW_BYTES
    || new Blob([content]).size > MAX_FORMATTED_PREVIEW_BYTES
}

// Bytes do not predict what the formatted view costs to draw. Measured in the
// running app, switching to it with a probe that survives a frozen main thread:
// a 1,500 row table blocked for 518ms, 3,000 rows for 1.7s, 6,000 rows for 6.8s
// and 12,000 rows for anywhere from 9.5 to 17 seconds - while a 500 KB document
// of 100,000 ordinary lines took 170ms. A table emits six nodes per row, so the
// row count is what to ask about, and the ceiling above never sees it: the 162
// KB table that froze the window for nearly seven seconds is under a third of
// it. Three thousand keeps the switch inside the couple of seconds the byte
// ceiling was already trying to buy.
export const MAX_FORMATTED_PREVIEW_TABLE_ROWS = 3_000
const formattedPreviewRowLimitLabel = MAX_FORMATTED_PREVIEW_TABLE_ROWS.toLocaleString("en-US")

/** Counts the lines that can begin a table row, skipping fenced code: a fence
    full of piped output is not a table, and refusing to draw it would cost the
    reader a view they could have had. Stops at the limit rather than counting a
    whole document out. */
function tableRowsPastTheLimit(content: string) {
  let fence: string | null = null
  let rows = 0
  for (const line of content.split("\n")) {
    const trimmed = line.trim()
    const opening = /^(`{3,}|~{3,})/.exec(trimmed)
    if (fence) {
      if (opening && trimmed.startsWith(fence)) fence = null
      continue
    }
    if (opening) {
      fence = opening[1][0].repeat(3)
      continue
    }
    // Two bars is the least a row of one cell can be written with.
    if (trimmed.startsWith("|") && trimmed.indexOf("|", 1) > 0 && ++rows > MAX_FORMATTED_PREVIEW_TABLE_ROWS) {
      return true
    }
  }
  return false
}

// Rows are not the only thing bytes fail to predict. Measured in the running
// app with the same probe, on documents of blank-line separated paragraphs, all
// of them under the byte ceiling: 20,000 blocks blocked the main thread for
// 517ms, 40,000 for 1.0s, 80,000 (234 KB) for 2.3s and 170,000 (510 KB) for
// 7.8s - the cost the row limit exists to keep out, reached through ordinary
// paragraphs instead. The count is what to ask about rather than the size, and
// that was measured both ways: 400,000 empty lines is 391 KB and draws no
// blocks at all in 387ms.
//
// Sixty thousand holds the worst case to about 1.8s, which is where the row
// limit put it too.
export const MAX_FORMATTED_PREVIEW_BLOCKS = 60_000
const formattedPreviewBlockLimitLabel = MAX_FORMATTED_PREVIEW_BLOCKS.toLocaleString("en-US")

/** Counts what will become a block: a non-blank line that starts one, outside
    fenced code. Blank lines inside a fence separate nothing - the fence is one
    block however much it holds - which is the same reason the row count skips
    them. Stops at the limit rather than counting a whole document out. */
function blocksPastTheLimit(content: string) {
  let fence: string | null = null
  let blocks = 0
  let inBlock = false
  for (const line of content.split("\n")) {
    const trimmed = line.trim()
    const opening = /^(`{3,}|~{3,})/.exec(trimmed)
    if (fence) {
      if (opening && trimmed.startsWith(fence)) fence = null
      continue
    }
    if (opening) {
      fence = opening[1]
      if (!inBlock && ++blocks > MAX_FORMATTED_PREVIEW_BLOCKS) return true
      inBlock = false
      continue
    }
    if (!trimmed) {
      inBlock = false
      continue
    }
    if (!inBlock) {
      inBlock = true
      if (++blocks > MAX_FORMATTED_PREVIEW_BLOCKS) return true
    }
  }
  return false
}

// The row limit counts rows, and a table can cost dearly without having many of
// them. Measured in the running app, all under the byte ceiling and under both
// the row and block limits: 2,000 columns by 5 rows (10,000 cells) blocked the
// main thread for 657ms, 200 by 121 (24,200 cells) for 2.9s, and 2,000 by 51 -
// 102,000 cells in 215 KB - for 62 seconds, during which the browser could not
// answer a health check.
//
// Cells rather than columns: the widest of those three is the cheapest. And
// alongside the row limit rather than in place of it, because they are separate
// axes - 1,500 rows cost 518ms where 10,000 cells cost 657ms. Twenty thousand
// holds the worst case near the couple of seconds the other limits aim at.
export const MAX_FORMATTED_PREVIEW_TABLE_CELLS = 20_000
const formattedPreviewCellLimitLabel = MAX_FORMATTED_PREVIEW_TABLE_CELLS.toLocaleString("en-US")

/** Counts the cells of every table row, skipping fenced code for the reason the
    row count does. A row's cells are its inner separators: "| a | b |" has three
    pipes and two cells. Stops at the limit rather than counting a whole document
    out. */
function tableCellsPastTheLimit(content: string) {
  let fence: string | null = null
  let cells = 0
  for (const line of content.split("\n")) {
    const trimmed = line.trim()
    const opening = /^(`{3,}|~{3,})/.exec(trimmed)
    if (fence) {
      if (opening && trimmed.startsWith(fence)) fence = null
      continue
    }
    if (opening) {
      fence = opening[1]
      continue
    }
    if (!trimmed.startsWith("|") || trimmed.indexOf("|", 1) < 0) continue
    let pipes = 0
    for (const character of trimmed) if (character === "|") pipes += 1
    cells += Math.max(pipes - 1, 0)
    if (cells > MAX_FORMATTED_PREVIEW_TABLE_CELLS) return true
  }
  return false
}

export function MarkdownEditor({ documentSession, onEdit, content, onChange, mode, readOnly = false, cannotSave = false, onLinkRefused }: MarkdownEditorProps) {
  if (mode === "source") return <SourceMarkdownEditor documentSession={documentSession} content={content} onChange={onChange} readOnly={readOnly} cannotSave={cannotSave} />
  if (formattedPreviewIsTooLarge(content)) {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        This document is too large for the formatted view ({formattedPreviewLimitLabel} limit). Switch to the Markdown source view to read and edit it.
      </div>
    )
  }
  if (blocksPastTheLimit(content)) {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        This document has more blocks than the formatted view can draw quickly ({formattedPreviewBlockLimitLabel} block limit). Switch to the Markdown source view to read and edit it.
      </div>
    )
  }
  if (tableRowsPastTheLimit(content)) {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        This document has more table rows than the formatted view can draw quickly ({formattedPreviewRowLimitLabel} row limit). Switch to the Markdown source view to read and edit it.
      </div>
    )
  }
  if (tableCellsPastTheLimit(content)) {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        This document has more table cells than the formatted view can draw quickly ({formattedPreviewCellLimitLabel} cell limit). Switch to the Markdown source view to read and edit it.
      </div>
    )
  }
  return <FormattedMarkdownPreview content={content} onEdit={onEdit} documentSession={documentSession} onLinkRefused={onLinkRefused} />
}

/** A WebView follows an anchor in place, so a link inside a document used to
    replace the whole app with that page: no back button on the native window,
    every open document gone, and the edits still only in memory with them - and
    since nothing was closing, the quit guard never ran. Links belong to the
    reader's browser, and only the schemes a document has any business carrying:
    anything else is refused rather than handed to the operating system. */
const openableSchemes = ["http:", "https:", "mailto:"]

function destroyPreview(preview: MarkdownPreview) {
  void preview.destroy().catch(() => { /* The preview is already detached. */ })
}

function openPreviewLink(event: React.MouseEvent<HTMLDivElement>, refused?: (message: string) => void) {
  const anchor = event.target instanceof Element ? event.target.closest("a") : null
  if (!anchor) return
  event.preventDefault()
  // What the document wrote, not what the framework rendered - see the anchor
  // renderer in editor/create-editor.
  const href = anchor.getAttribute(DOCUMENT_HREF) ?? anchor.getAttribute("href")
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
    // Relative and not a Markdown document - a text file, a PDF, an image
    // sitting beside the document. There is nothing here that opens it.
    refused?.(refusedLinkMessage(href))
    return
  }
  if (openableSchemes.includes(url.protocol)) BrowserOpenURL(url.href)
  else refused?.(refusedLinkMessage(href))
}

/** A middle click fires auxclick and no click at all, so the guard above has to
    be reached from both. The right button raises auxclick too and belongs to the
    context menu, which is why only button 1 is taken. */
function openPreviewLinkFromMiddleClick(event: React.MouseEvent<HTMLDivElement>, refused?: (message: string) => void) {
  if (event.button !== 1) return
  openPreviewLink(event, refused)
}

/**
 * Formatted mode is intentionally read-only. A renderer's idea of the document is
 * its own, while CodeMirror keeps the literal file bytes. Editing is therefore
 * confined to source mode and this component only mirrors content.
 */
function FormattedMarkdownPreview(
  { content, onEdit, documentSession, onLinkRefused }: Pick<MarkdownEditorProps, "content" | "onEdit" | "documentSession" | "onLinkRefused">,
) {
  const host = useRef<HTMLDivElement>(null)
  const previewRef = useRef<MarkdownPreview | null>(null)
  const latestContentRef = useRef(content)
  latestContentRef.current = content
  const [state, setState] = useState<"preparing" | "ready" | "failed">("preparing")

  // The source pane remembers where the reader was and this did not: measured in
  // the running app on a three hundred paragraph document, the source came back
  // at scrollTop 4020 every time and this came back at 0, eleven thousand pixels
  // above where they had got to. A block rather than a pixel, for the reason
  // written in editor-position.ts: the pane may have been resized between the two
  // visits, and then the same pixel is a different place.
  const blocks = () => [...(host.current?.querySelectorAll<HTMLElement>(PREVIEW_BLOCK_SELECTOR) ?? [])]

  const recordPlace = () => {
    const pane = host.current
    // No session means nothing to key a place on - a preview rendered outside a
    // tab, as the tests do - so there is nothing to remember either.
    if (!pane || state !== "ready" || documentSession === undefined) return
    const found = blocks()
    if (!found.length) return
    const top = pane.getBoundingClientRect().top
    const first = found.findIndex((block) => block.getBoundingClientRect().bottom > top)
    rememberPreviewPosition(documentSession, {
      blockIndex: first < 0 ? found.length - 1 : first,
      blockCount: found.length,
    })
  }

  const restorePlace = () => {
    if (documentSession === undefined) return
    // A link that named a fragment has already decided where this document
    // starts, and the place remembered a moment ago is the fragment's own
    // scroll, written down while the preview was still filling in.
    if (readerAskedForAFragment()) return
    const found = blocks()
    const index = recallPreviewPosition(documentSession, found.length)
    if (index === null) return
    found[index]?.scrollIntoView({ block: "start" })
  }

  // Not in the build, where setState("ready") has only been asked for: the pane
  // is h-0 until that lands, so scrolling it then moves nothing. Once ready is
  // committed the pane has its height, and a frame after that it has been laid
  // out.
  useEffect(() => {
    if (state !== "ready") return
    const frame = requestAnimationFrame(restorePlace)
    return () => cancelAnimationFrame(frame)
    // Restoring belongs to the moment this preview became ready, which happens
    // once per built instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  useEffect(() => {
    if (!host.current) return
    let disposed = false

    // The renderer still owns the main thread while an allowed document is parsed.
    // React can run this effect inside the same frame budget as the commit, so
    // two frames hand the compositor one paint first: one schedules the second,
    // and the second starts the build only after the status has been drawn.
    let secondFrame = 0
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => void build())
    })

    async function build() {
      let instance: MarkdownPreview | null = null
      try {
        if (disposed || !host.current) return
        const initialSource = latestContentRef.current
        // A throw while React draws does not reach the catch below - it
        // escapes to window.onerror and leaves the pane blank - so the renderer
        // reports one and the same failure is shown.
        instance = await createMarkdownPreview(host.current, initialSource, () => {
          if (!disposed) setState("failed")
        })
        if (disposed) {
          destroyPreview(instance)
          return
        }
        previewRef.current = instance
        const latestSource = latestContentRef.current
        if (latestSource !== initialSource) instance.update(latestSource)
        setState("ready")
      } catch {
        if (instance) {
          if (previewRef.current === instance) previewRef.current = null
          destroyPreview(instance)
        }
        if (!disposed) setState("failed")
      }
    }

    return () => {
      disposed = true
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
      const instance = previewRef.current
      previewRef.current = null
      if (instance) destroyPreview(instance)
    }
  }, [])

  useEffect(() => {
    const instance = previewRef.current
    if (!instance) return
    try {
      instance.update(content)
    } catch {
      previewRef.current = null
      destroyPreview(instance)
      setState("failed")
    }
  }, [content])

  /** An image reference the preview cannot load left a stray broken glyph and
      some loose alt text, and said nothing about why. Measured in the app, three
      quite different cases rendered identically: a PNG sitting in a folder beside
      the document, a path with no file behind it, and a remote address. The first
      of those cannot work at all as things stand - a relative path resolves
      against the app's own origin rather than the document's folder - so the
      reader is owed a reference that reads as one instead of debris.

      An error event on an image does not bubble, so this listens on the capture
      phase, which does reach it. */
  useEffect(() => {
    const element = host.current
    if (!element) return
    const mark = (event: Event) => {
      if (!(event.target instanceof HTMLImageElement)) return
      event.target.setAttribute("data-image-missing", "")
      // The stylesheet draws the placeholder and takes the alt text to be its
      // label, which a document is free not to have written: ![](photo.png)
      // came out a bordered empty box, and alt="" means decorative, so a screen
      // reader was told nothing was there at all. The reference the document
      // made is what identifies it - read off the attribute rather than .src,
      // which has been resolved against this window's own origin by now.
      if (event.target.getAttribute("alt")) return
      // Bounded, because this is read aloud. A base64 data URL is an ordinary way
      // to embed an image in a self-contained file, and one of 4000 characters
      // made a 4022 character label - clipped on screen by WebKit, not clipped in
      // the accessibility tree. From the front, like the refused-link message
      // that names the same kind of thing: what is long here is a URL, and its
      // scheme and beginning say which image this was. The author's own alt text
      // is left whole above - bounding that would be editing what they wrote.
      const reference = event.target.getAttribute("src")
      event.target.setAttribute("alt", reference ? shortenName(reference) : "Missing image")
    }
    element.addEventListener("error", mark, true)
    return () => element.removeEventListener("error", mark, true)
  }, [])

  // Switching here dropped the keyboard on <body>: the source editor held it and
  // simply unmounted, and this pane had nothing focusable, so the reader saw the
  // first screen of a long document and could not scroll past it. Claimed only
  // when nothing else took it, and only once ready - while preparing the host is
  // inert, and an inert element refuses focus.
  useEffect(() => {
    if (state !== "ready") return
    if (document.activeElement === document.body) host.current?.focus()
  }, [state])

  if (state === "failed") {
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
        The formatted view could not be opened. Your text is unchanged - switch to the source view to read and edit it.
      </div>
    )
  }

  // The size gate refuses the measured multi-second case, but allowed documents
  // still parse synchronously. Keep the status painted while that shorter work
  // runs. The host stays mounted underneath because the renderer needs a root.
  return (
    <div
      aria-busy={state === "preparing" ? true : undefined}
      className="relative flex min-h-0 flex-1 flex-col"
    >
      {state === "preparing" && (
        <div role="status" aria-live="polite" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground">
          Preparing the formatted view. A long document can take a few seconds, and your text is untouched.
        </div>
      )}
      {/* The preview is read-only and has nothing focusable inside it, so a
          reader without a pointer saw the first screen and nothing else: measured
          at 11700px of content in a 707px pane. A focusable scroller gets the
          arrow and page keys from the browser, and needs a name to be one. */}
      <div
        ref={host}
        tabIndex={state === "ready" ? 0 : -1}
        aria-label="Formatted Markdown preview"
        aria-hidden={state === "preparing" ? true : undefined}
        inert={state === "preparing" ? true : undefined}
        className={cn(PREVIEW_PANE_CLASS, "min-h-0 overflow-y-auto outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/50", state === "ready" ? "flex-1" : "h-0 overflow-hidden")}
        // Copying out of the preview used to hand over the rendering: styled HTML
        // for anything that takes it, and for plain text the words with the syntax
        // stripped - a heading without its hashes, a table as tab-separated cells.
        // In an editor whose whole claim is that the text on disk is the only
        // copy, copying has to give back that text.
        // Select-all in a document view means the document. Left to the browser
        // it took the whole window: measured in the running app, 174 characters
        // of the tab's name, "Favorites" and the sidebar's own sentence about
        // starring things, with the document among it. The copy handler below
        // then stood aside, correctly, because that selection is not inside this
        // pane - and the chrome went to the clipboard. The source view has never
        // had this problem; CodeMirror answers the key itself.
        onKeyDown={(event) => {
          if (event.key !== "a" || !(event.metaKey || event.ctrlKey)) return
          const document_ = event.currentTarget.querySelector(`.${PREVIEW_DOCUMENT_CLASS}`)
          if (!document_) return
          event.preventDefault()
          const whole = window.document.createRange()
          whole.selectNodeContents(document_)
          const selection = window.getSelection()
          selection?.removeAllRanges()
          selection?.addRange(whole)
        }}
        onCopy={(event) => {
          const markdown = markdownForSelection(latestContentRef.current, window.getSelection(), event.currentTarget)
          if (markdown === null) return
          event.preventDefault()
          event.clipboardData.setData("text/plain", markdown)
          // Both flavours, because preventDefault above cancelled the ones the
          // browser had. Without the second, an application that prefers html
          // and falls back to plain - Google Docs, Word, Slack - pasted the
          // Markdown source literally.
          const html = htmlForSelection(window.getSelection(), event.currentTarget)
          if (html) event.clipboardData.setData("text/html", html)
        }}
        // The same answer down the other pipe. A selection dragged out of here
        // would have carried what the browser makes of the rendering - the same
        // flattened words and styled HTML that copying used to hand over - so the
        // two ways text leaves this pane would have disagreed about what the
        // document is.
        onDragStart={(event) => {
          const markdown = markdownForSelection(latestContentRef.current, window.getSelection(), event.currentTarget)
          if (markdown === null) return
          event.dataTransfer.setData("text/plain", markdown)
          const html = htmlForSelection(window.getSelection(), event.currentTarget)
          if (html) event.dataTransfer.setData("text/html", html)
        }}
        onScroll={recordPlace}
        onClick={(event) => openPreviewLink(event, onLinkRefused)}
        onAuxClick={(event) => openPreviewLinkFromMiddleClick(event, onLinkRefused)}
        // A double-click on a link would both follow it and start editing, so the
        // link handler above is left to its own click and this only fires where
        // there is nothing to follow.
        onDoubleClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) return
          onEdit?.()
        }}
      />
    </div>
  )
}
