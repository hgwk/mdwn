import { syntaxTree } from "@codemirror/language"
import { type EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { bareAddress, linkTarget, referencesOf } from "@/editor/link-references"
import { isAddress } from "@/editor/plain-text"
import { followMarkdownHref } from "@/lib/follow-link"

/** The address a link at this position points to, or null where there is none.
    A link's target, an autolink's address, or a bare address GFM recognises. */
export function linkTargetAt(state: EditorState, pos: number): string | null {
  for (let node: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === "Link") return linkTarget(node, (from, to) => state.sliceDoc(from, to), referencesOf(state))?.href ?? null
    if (node.name === "Autolink") {
      const url = node.getChild("URL")
      return url ? bareAddress(state.sliceDoc(url.from, url.to)) : null
    }
    if (node.name === "URL") {
      const parent = node.parent?.name
      // Among the words of a link it points where the link does; in brackets
      // that make no link it is one itself.
      if (parent === "Link" && !isAddress(node) && !linkTarget(node.parent!, (from, to) => state.sliceDoc(from, to), referencesOf(state))) {
        return bareAddress(state.sliceDoc(node.from, node.to))
      }
      if (parent === "Link" || parent === "Autolink" || parent === "Image") continue
      const written = state.sliceDoc(node.from, node.to)
      return parent === "LinkReference" ? written.replace(/^<(.*)>$/, "$1") : bareAddress(written)
    }
    if (node.name === "Image") return null
  }
  return null
}

/** Whether the caret or a selection is on this line, which is where the live
    preview shows the Markdown instead of the link it makes. */
function lineIsRevealed(state: EditorState, pos: number): boolean {
  const line = state.doc.lineAt(pos).number
  return state.selection.ranges.some((range) =>
    state.doc.lineAt(range.from).number <= line && line <= state.doc.lineAt(range.to).number)
}

/**
 * Pressing a link follows it, as in Obsidian's live preview: on a line the
 * reader is not writing on, the link is drawn as a link and acts like one. On the
 * line being written, the text is the Markdown and a press places the caret
 * like anywhere else - Cmd-click (Ctrl-click off the Mac) follows from there.
 *
 * Handled on the press rather than the click: the press would put the caret on
 * the line, which reveals its syntax and moves the link out from under the
 * pointer before the click arrives.
 */
export function followLinks(refused: () => ((message: string) => void) | undefined) {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0 || event.shiftKey || event.altKey) return false
      const modified = event.metaKey || (event.ctrlKey && !/Mac/.test(navigator.platform))
      // Control-click on a Mac is the context menu.
      if (event.ctrlKey && !modified) return false
      const drawn = event.target instanceof Element ? event.target.closest(".cm-md-link") : null
      if (!drawn) return false
      const pos = view.posAtDOM(drawn)
      // A drawn table's links stand for no position in the text, so they
      // carry their own address.
      const href = drawn.getAttribute("data-href") ?? linkTargetAt(view.state, pos)
      if (!href || (!modified && lineIsRevealed(view.state, pos))) return false
      event.preventDefault()
      followMarkdownHref(href.trim(), refused())
      return true
    },
  })
}
