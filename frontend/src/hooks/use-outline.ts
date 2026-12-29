import type { EditorView } from "@codemirror/view"
import { useCallback, useEffect, useRef, useState } from "react"

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { frontEditor } from "@/lib/front-editor"
import { type Heading, headingsIn } from "@/lib/headings"

/** The headings are read again once typing pauses for this long: it costs more
    the longer the document, and must not be part of a keystroke. */
const SETTLED_MS = 250
/** A scroll this soon after the caret moved is the caret being brought into view. */
const CARET_SCROLL_MS = 150
/** A heading this close under the top of the pane is the one being read. */
const TOP_PX = 32

/** The document's headings, and which of them the reader is under: by the caret
    when it moves, and by the top of the pane when that is scrolled. */
export function useOutline(content: string) {
  const [headings, setHeadings] = useState(() => headingsIn(content))
  const [current, setCurrent] = useState(-1)
  const latest = useRef({ headings, content, read: content })
  latest.current.content = content
  const locate = useRef(() => {})

  useEffect(() => {
    if (latest.current.read === content) return
    const timer = window.setTimeout(() => {
      const next = headingsIn(content)
      const before = latest.current.headings
      latest.current = { headings: next, content, read: content }
      // Lines move at every Enter, and the list shows none of them.
      if (!sameNames(before, next)) setHeadings(next)
      locate.current()
    }, SETTLED_MS)
    return () => window.clearTimeout(timer)
  }, [content])

  useEffect(() => {
    let frame = 0
    let byCaret = false
    let caretMovedAt = -CARET_SCROLL_MS
    let caret = frontEditor()?.state.selection.main.head
    locate.current = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        const editor = frontEditor()
        if (!editor) return
        const { doc, selection } = editor.state
        setCurrent(headingAbove(latest.current.headings, doc.lineAt(byCaret ? selection.main.head : topOf(editor)).number))
      })
    }
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.matches(`#${DOCUMENT_PANEL_ID} .cm-scroller`)) return
      if (performance.now() - caretMovedAt < CARET_SCROLL_MS) return
      byCaret = false
      locate.current()
    }
    const onSelection = () => {
      const editor = frontEditor()
      const head = editor?.state.selection.main.head
      if (!editor?.hasFocus || head === caret) return
      // An editor only now built puts its caret back; the reader has not moved it.
      const moved = caret !== undefined
      caret = head
      if (!moved) return
      byCaret = true
      caretMovedAt = performance.now()
      locate.current()
    }
    locate.current()
    // Scrolling does not bubble, and the editor is built again for each document.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true })
    document.addEventListener("selectionchange", onSelection)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("scroll", onScroll, { capture: true })
      document.removeEventListener("selectionchange", onSelection)
    }
  }, [])

  /** The line a heading is on now, which typing may have moved since it was read. */
  const lineOf = useCallback((index: number) => {
    const { content: now, read, headings: known } = latest.current
    return (now === read ? known : headingsIn(now))[index]?.line
  }, [])

  return { headings, current, lineOf }
}

function sameNames(before: readonly Heading[], next: readonly Heading[]) {
  return before.length === next.length
    && before.every(({ text, level }, index) => text === next[index].text && level === next[index].level)
}

/** The last heading at or above a line, or -1 before the first. */
function headingAbove(headings: readonly Heading[], line: number) {
  let [low, high] = [0, headings.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (headings[middle].line <= line) low = middle + 1
    else high = middle
  }
  return low - 1
}

function topOf(editor: EditorView) {
  const top = editor.scrollDOM.getBoundingClientRect().top
  return editor.lineBlockAtHeight(top - editor.documentTop + TOP_PX).from
}
