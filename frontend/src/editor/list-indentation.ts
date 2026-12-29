import { syntaxTree } from "@codemirror/language"
import type { EditorState, Range } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { textRedraws } from "@/editor/redraw"

/**
 * The spaces a nested list item is indented by, set in the code's face, where
 * a space is as wide as a letter. In the text's own they are a quarter of one,
 * and the two spaces most lists are nested by moved an item by less than its
 * bullet's width: three levels of a plan read as one.
 */
const indent = Decoration.mark({ class: "cm-md-list-indent" })

function inList(state: EditorState, pos: number): boolean {
  let list = false
  for (let node = syntaxTree(state).resolveInner(pos, 1); node.parent; node = node.parent) {
    // Code has that face already.
    if (node.name === "FencedCode" || node.name === "CodeBlock") return false
    if (node.name === "ListItem") list = true
  }
  return list
}

function indents(view: EditorView): DecorationSet {
  const { state } = view
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      const width = /^[ \t]+(?=\S)/.exec(line.text)?.[0].length
      if (width && inList(state, line.from + width)) found.push(indent.range(line.from, line.from + width))
    }
  }
  return Decoration.set(found)
}

export const listIndentation = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = indents(view) }
  update(update: ViewUpdate) { if (textRedraws(update)) this.decorations = indents(update.view) }
}, { decorations: (plugin) => plugin.decorations })
