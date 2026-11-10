import type { DocumentLocation } from "@/editor/document-location"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

interface MarkdownEditorProps {
  documentSession: number | undefined
  content: string
  onChange: (content: string) => void
  readOnly?: boolean
  cannotSave?: boolean
  /** A link the app declines to follow. Silence here read as a broken app. */
  onLinkRefused?: (message: string) => void
  location?: DocumentLocation
}

/**
 * The document pane: one surface that is both the writing and the reading, as in
 * Obsidian's live preview. There used to be a second, read-only formatted view
 * beside it and a switch between the two; the editor draws the Markdown as what
 * it means on every line but the one being written, so the switch only stood
 * between the reader and their text.
 */
export function MarkdownEditor(props: MarkdownEditorProps) {
  return <SourceMarkdownEditor {...props} />
}
