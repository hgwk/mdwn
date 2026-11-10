import { BrowserOpenURL } from "../../wailsjs/runtime/runtime"

import {
  decodeMarkdownFragment,
  isLocalMarkdownHref,
  OPEN_MARKDOWN_LINK_EVENT,
  refusedLinkMessage,
  type OpenMarkdownLinkDetail,
} from "@/lib/markdown-link"
import { requestReveal } from "@/lib/reveal-line"

const openableSchemes = ["http:", "https:", "mailto:"]

/**
 * Follows a link the way a reader expects: a heading in this document, another
 * Markdown document in the workspace, or a web or email address in the system's
 * own browser or mail program. Anything else is refused aloud - a deliberate
 * refusal the reader cannot see reads as an app whose links are broken.
 */
export function followMarkdownHref(href: string, refused?: (message: string) => void) {
  if (href.startsWith("#")) {
    const fragment = decodeMarkdownFragment(href.slice(1))
    if (fragment) requestReveal({ fragment })
    return
  }
  if (isLocalMarkdownHref(href)) {
    window.dispatchEvent(new CustomEvent<OpenMarkdownLinkDetail>(OPEN_MARKDOWN_LINK_EVENT, { detail: { href } }))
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
