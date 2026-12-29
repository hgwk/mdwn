import { EditorView, ViewPlugin } from "@codemirror/view"

import { copiedHere } from "@/editor/copy-formatted"
import { insideCode } from "@/editor/in-code"
import { readSelection } from "@/editor/read-through"

/**
 * Formatted text pasted from a web page or a word processor arrives as the
 * Markdown that says the same thing, as in Obsidian, rather than as its bare
 * words. Into code it stays plain, and Cmd+Shift+V (paste-plain.ts) pastes
 * plain anywhere.
 */

type Convert = typeof import("@/lib/html-to-markdown").htmlToMarkdown
let convert: Convert | null = null

/** The conversion's code, which the first screen does not need. Asked for as
    an editor opens, so it is there by the time anything is pasted. */
export async function loadPasteConversion() {
  convert ??= (await import("@/lib/html-to-markdown")).htmlToMarkdown
}

export function pasteFormattedText() {
  return [
    ViewPlugin.define(() => {
      void loadPasteConversion().catch(() => undefined)
      return {}
    }),
    EditorView.domEventHandlers({
      paste(event, view) {
        const html = event.clipboardData?.getData("text/html")
        // MDWN's own formatted copy carries its Markdown beside it, which is the
        // text; the rendering would come back with its tasks and notes flattened.
        if (html?.includes(copiedHere)) return false
        if (!html || view.state.readOnly || !readSelection(view) || insideCode(view.state, view.state.selection.main.head, -1)) return false
        if (!convert) {
          // Pasted before the code came. What is on the clipboard can only be
          // read now, so it is held and put in when the code is there - as its
          // plain words if it never is.
          const plain = event.clipboardData?.getData("text/plain") ?? ""
          event.preventDefault()
          void loadPasteConversion().catch(() => undefined).then(() => insert(view, convert?.(html) ?? plain))
          return true
        }
        const markdown = convert(html)
        if (!markdown) return false
        event.preventDefault()
        insert(view, markdown)
        return true
      },
    }),
  ]
}

function insert(view: EditorView, text: string) {
  if (!text || !view.dom.isConnected || view.state.readOnly) return
  view.dispatch(view.state.replaceSelection(text.replace(/\r\n?|\n/g, view.state.lineBreak)), {
    scrollIntoView: true, userEvent: "input.paste",
  })
}
