import { syntaxTree } from "@codemirror/language"
import { type EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { followMarkdownHref } from "@/lib/follow-link"

/** The address a link at this position points to, or null where there is none.
    A link's target, an autolink's address, or a bare address GFM recognises. */
export function linkTargetAt(state: EditorState, pos: number): string | null {
  for (let node: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === "Link" || node.name === "Autolink") {
      const url = node.getChild("URL")
      return url ? state.sliceDoc(url.from, url.to) : null
    }
    if (node.name === "URL") {
      const parent = node.parent?.name
      if (parent === "Link" || parent === "Autolink" || parent === "Image") continue
      return state.sliceDoc(node.from, node.to)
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
      const href = linkTargetAt(view.state, pos)
      if (!href || (!modified && lineIsRevealed(view.state, pos))) return false
      event.preventDefault()
      followMarkdownHref(href.trim(), refused())
      return true
    },
  })
}
