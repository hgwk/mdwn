import { EditorView } from "@codemirror/view"

import { copiedHere } from "@/editor/copy-formatted"
import { insideCode } from "@/editor/in-code"
import { htmlToMarkdown } from "@/lib/html-to-markdown"

/**
 * Formatted text pasted from a web page or a word processor arrives as the
 * Markdown that says the same thing, as in Obsidian, rather than as its bare
 * words. Into code it stays plain, and Cmd+Shift+V (paste-plain.ts) pastes
 * plain anywhere.
 */
export function pasteFormattedText() {
  return EditorView.domEventHandlers({
    paste(event, view) {
      const html = event.clipboardData?.getData("text/html")
      // MDWN's own formatted copy carries its Markdown beside it, which is the
      // text; the rendering would come back with its tasks and notes flattened.
      if (html?.includes(copiedHere)) return false
      if (!html || view.state.readOnly || insideCode(view.state, view.state.selection.main.head, -1)) return false
      const markdown = htmlToMarkdown(html)
      if (!markdown) return false
      event.preventDefault()
      view.dispatch(view.state.replaceSelection(markdown.replace(/\n/g, view.state.lineBreak)), {
        scrollIntoView: true, userEvent: "input.paste",
      })
      return true
    },
  })
}
