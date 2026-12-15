import type { ComponentProps } from "react"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

/**
 * The document pane: one surface that is both the writing and the reading, as in
 * Obsidian's live preview. There used to be a second, read-only formatted view
 * beside it and a switch between the two; the editor draws the Markdown as what
 * it means on every line but the one being written, so the switch only stood
 * between the reader and their text.
 */
export function MarkdownEditor(props: ComponentProps<typeof SourceMarkdownEditor>) {
  return <SourceMarkdownEditor {...props} />
}
