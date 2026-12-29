import { syntaxTree } from "@codemirror/language"
import { EditorSelection } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { readSelection } from "@/editor/read-through"

/** An address on its own: what a copied link looks like on the clipboard. */
const address = /^(?:https?:\/\/|mailto:)\S+$/i

/** Where a selection is already something other than words, so a link around
    it would break what is there. */
const literal = new Set(["InlineCode", "FencedCode", "CodeBlock", "Link", "Image", "URL", "Autolink", "HTMLBlock"])

/**
 * Words selected and an address pasted over them become a link, as in Obsidian:
 * "[the words](address)" instead of the words thrown away for the address.
 *
 * CodeMirror's Markdown support ships this too, and it is switched off where the
 * editor is built: it wrote into the document while the editor was read-only -
 * which is how this pane is held while an unsaved-changes prompt is settling -
 * and it kept the newline a copied address often ends with inside the link.
 */
export const pasteAddressAsLink = EditorView.domEventHandlers({
  paste(event, view) {
    if (view.state.readOnly) return false
    const pasted = event.clipboardData?.getData("text/plain")?.trim()
    if (!pasted || !address.test(pasted) || !readSelection(view)) return false
    const { state } = view
    const ranges = state.selection.ranges
    if (ranges.some((range) => range.empty || !linkable(view, range.from, range.to))) return false
    event.preventDefault()
    view.dispatch(state.changeByRange((range) => {
      const insert = `[${state.sliceDoc(range.from, range.to)}](${pasted})`
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.cursor(range.from + insert.length),
      }
    }), { scrollIntoView: true, userEvent: "input.paste" })
    return true
  },
})

function linkable(view: EditorView, from: number, to: number): boolean {
  const text = view.state.sliceDoc(from, to)
  // A selected address is being replaced, not named; and a link is one line.
  if (address.test(text.trim()) || /[\r\n]/.test(text)) return false
  let clear = true
  syntaxTree(view.state).iterate({
    from, to,
    enter: (node) => {
      if (literal.has(node.name)) clear = false
      return clear
    },
  })
  // The node the selection sits inside counts too: iterate only enters what
  // overlaps, and a selection inside inline code overlaps the code itself.
  for (let node = syntaxTree(view.state).resolveInner(from, 1); node.parent; node = node.parent) {
    if (literal.has(node.name)) return false
  }
  return clear
}
