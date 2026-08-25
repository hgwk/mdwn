import { useEffect, useRef } from "react"

import { PREVIEW_PANE_CLASS } from "@/editor/preview-markup"

import {
  OPEN_MARKDOWN_LINK_EVENT,
  resolveMarkdownLink,
  scrollMarkdownFragment,
  type OpenMarkdownLinkDetail,
} from "@/lib/markdown-link"

export function useMarkdownLinks(workspacePath: string | undefined, activePath: string | null, openDocument: (path: string) => Promise<void>) {
  const workspacePathRef = useRef(workspacePath)
  const activePathRef = useRef(activePath)
  const openDocumentRef = useRef(openDocument)
  workspacePathRef.current = workspacePath
  activePathRef.current = activePath
  openDocumentRef.current = openDocument

  useEffect(() => {
    let navigation = 0
    let cancelPendingScroll: (() => void) | null = null
    const openLink = (event: Event) => {
      const root = workspacePathRef.current
      const current = activePathRef.current
      if (!root || !current || !(event instanceof CustomEvent) || typeof event.detail?.href !== "string") return
      const target = resolveMarkdownLink(root, current, (event as CustomEvent<OpenMarkdownLinkDetail>).detail.href)
      if (!target) return

      const request = ++navigation
      cancelPendingScroll?.()
      cancelPendingScroll = null
      void (async () => {
        try {
          await openDocumentRef.current(target.path)
        } catch {
          return
        }
        if (request !== navigation || !target.fragment) return
        cancelPendingScroll = waitForMarkdownFragment(
          target.fragment,
          () => activePathRef.current === target.path,
        )
      })()
    }
    window.addEventListener(OPEN_MARKDOWN_LINK_EVENT, openLink)
    return () => {
      navigation += 1
      cancelPendingScroll?.()
      window.removeEventListener(OPEN_MARKDOWN_LINK_EVENT, openLink)
    }
  }, [])
}

function waitForMarkdownFragment(fragment: string, isTargetActive: () => boolean): () => void {
  let observer: MutationObserver | null = null
  let expiryTimer: number | null = null
  let startTimer: number | null = null
  let stopped = false

  const stop = () => {
    if (stopped) return
    stopped = true
    observer?.disconnect()
    if (startTimer !== null) window.clearTimeout(startTimer)
    if (expiryTimer !== null) window.clearTimeout(expiryTimer)
  }
  const tryScroll = () => {
    if (!isTargetActive()) return false
    const preview = document.querySelector<HTMLElement>(`.${PREVIEW_PANE_CLASS}`)
    return preview ? scrollMarkdownFragment(preview, fragment) : false
  }

  // Opening an already-loaded tab resolves before React commits the new pane.
  // Start in the next task, then watch the renderer's asynchronous DOM construction.
  startTimer = window.setTimeout(() => {
    startTimer = null
    if (stopped || tryScroll()) {
      stop()
      return
    }
    observer = new MutationObserver(() => {
      if (tryScroll()) stop()
    })
    observer.observe(document.body, { attributes: true, characterData: true, childList: true, subtree: true })
    if (tryScroll()) {
      stop()
      return
    }
    expiryTimer = window.setTimeout(stop, 4_000)
  }, 0)

  return stop
}
