import { syntaxTree } from "@codemirror/language"
import type { Range } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

import { frontMatterEnd } from "@/editor/front-matter"
import { insideCode } from "@/editor/in-code"
import { textRedraws } from "@/editor/redraw"

/**
 * "#tag" in the text drawn as a tag, as Obsidian draws it: the words stay
 * exactly as typed, only marked. A tag starts after a space or the start of a
 * line, holds a letter, and may nest with "/" - "#project/mdwn". Not in code, a
 * link's address or a heading's own hashes, and never a number alone: "#1" is
 * an issue, and "#" followed by a space is a heading.
 */

const tag = /(^|[\s(])(#[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu
const marked = Decoration.mark({ class: "cm-md-tag" })
const notHere = new Set(["URL", "Link", "Image", "Autolink", "HeaderMark", "LinkReference"])

function tags(view: EditorView): DecorationSet {
  const { state } = view
  const found: Range<Decoration>[] = []
  // A tag in the opening field block is a YAML value, not a mark in the text.
  const matterEnd = frontMatterEnd(state)
  for (const { from, to } of view.visibleRanges) {
    for (let pos = Math.max(from, matterEnd + 1); pos <= to;) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      if (!line.text.includes("#")) continue
      for (const match of line.text.matchAll(tag)) {
        const start = line.from + match.index + match[1].length
        const end = start + match[2].length
        if (insideCode(state, start)) continue
        let excluded = false
        for (let node = syntaxTree(state).resolveInner(start, 1); node.parent; node = node.parent) {
          if (notHere.has(node.name)) { excluded = true; break }
        }
        if (!excluded) found.push(marked.range(start, end))
      }
    }
  }
  return Decoration.set(found, true)
}

export const liveTags = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = tags(view) }
  update(update: ViewUpdate) {
    if (textRedraws(update)) this.decorations = tags(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })
