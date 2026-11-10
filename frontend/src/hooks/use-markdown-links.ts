import { useEffect, useRef } from "react"

import {
  OPEN_MARKDOWN_LINK_EVENT,
  resolveMarkdownLink,
  refusedLinkMessage,
  type OpenMarkdownLinkDetail,
} from "@/lib/markdown-link"
import { dropHeldReveal, holdRevealForNextEditor, requestReveal } from "@/lib/reveal-line"

export function useMarkdownLinks(
  workspacePath: string | undefined,
  activePath: string | null,
  openDocument: (path: string) => Promise<void>,
  /** Said when a link is one MDWN will not follow. Measured in the app: a link
      to a document above the workspace root did nothing and said nothing, while
      a link to a missing document beside it answered by name. The only refusal a
      click can reach here is a path climbing out of the workspace; the rest are
      filtered before the event is dispatched. */
  onRefused?: (message: string) => void,
) {
  const workspacePathRef = useRef(workspacePath)
  const activePathRef = useRef(activePath)
  const openDocumentRef = useRef(openDocument)
  const onRefusedRef = useRef(onRefused)
  workspacePathRef.current = workspacePath
  activePathRef.current = activePath
  openDocumentRef.current = openDocument
  onRefusedRef.current = onRefused

  useEffect(() => {
    const openLink = (event: Event) => {
      const root = workspacePathRef.current
      const current = activePathRef.current
      if (!root || !current || !(event instanceof CustomEvent) || typeof event.detail?.href !== "string") return
      const href = (event as CustomEvent<OpenMarkdownLinkDetail>).detail.href
      const target = resolveMarkdownLink(root, current, href)
      if (!target) {
        onRefusedRef.current?.(refusedLinkMessage(href))
        return
      }
      const fragment = target.fragment
      // The editor on screen is this document's, and it turns the fragment
      // into a line itself. Another document's editor does not exist until it
      // is opened, so the fragment waits for it.
      if (target.path === current) {
        if (fragment) requestReveal({ fragment })
        return
      }
      if (fragment) holdRevealForNextEditor({ fragment })
      // Not opened, so the fragment must not reach whichever editor is next.
      void openDocumentRef.current(target.path).catch(() => { if (fragment) dropHeldReveal() })
    }
    window.addEventListener(OPEN_MARKDOWN_LINK_EVENT, openLink)
    return () => window.removeEventListener(OPEN_MARKDOWN_LINK_EVENT, openLink)
  }, [])
}
