import { markdown } from "@codemirror/lang-markdown"
import { syntaxHighlighting } from "@codemirror/language"
import { MergeView } from "@codemirror/merge"
import { EditorState } from "@codemirror/state"
import { EditorView, highlightSpecialChars } from "@codemirror/view"
import { GFM } from "@lezer/markdown"

import { inkHighlightStyle, sourceTheme } from "@/editor/source-theme"

export interface Comparison {
  destroy: () => void
}

export interface ComparisonSide {
  label: string
  content: string
}

/**
 * Two documents beside each other, both read-only.
 *
 * Read-only is not a simplification, it is the point: this draws the bytes of
 * two files that each already have an editor of their own, and a surface here
 * that could write would be a second owner of one of them. So no revert
 * controls either - @codemirror/merge offers arrows that copy a change from one
 * side into the other, and taking them would mean this view editing a document
 * it does not own.
 *
 * The same theme, highlighting and control-character marking as the source
 * editor, because it is the same text: a reader should not have to re-learn what
 * they are looking at to compare two of them.
 */
export function createComparison(
  parent: HTMLElement, left: ComparisonSide, right: ComparisonSide,
): Comparison {
  const side = (content: string) => ({
    doc: content,
    extensions: [
      markdown({ extensions: [GFM] }),
      syntaxHighlighting(inkHighlightStyle),
      highlightSpecialChars(),
      sourceTheme,
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorView.lineWrapping,
      EditorState.tabSize.of(2),
    ],
  })

  const view = new MergeView({
    parent,
    a: side(left.content),
    b: side(right.content),
    // Whole documents, not just the changed parts: a Markdown file is prose, and
    // a paragraph that did not change is the context that makes the one that did
    // readable.
    collapseUnchanged: undefined,
    highlightChanges: true,
    gutter: true,
  })

  const panes = [...parent.querySelectorAll<HTMLElement>(".cm-mergeView .cm-editor")]
  panes.forEach((pane, index) => {
    const content = pane.querySelector<HTMLElement>(".cm-content")
    content?.setAttribute("aria-label", index === 0 ? left.label : right.label)
  })

  // MergeView lays itself out at the full height of the taller document and
  // expects its container to be the scroller, so this element is where a long
  // comparison is scrolled - one scroller for both columns, which is what keeps
  // the two sides on the same line. It is the reader's only way through by
  // keyboard, and a div full of text does not take the arrow and page keys
  // without being focusable, nor say what it is without a name.
  const scroller = parent.querySelector<HTMLElement>(".cm-mergeView")
  scroller?.setAttribute("tabindex", "0")
  scroller?.setAttribute("aria-label", `Comparison of ${left.label} and ${right.label}`)

  return {
    destroy: () => view.destroy(),
  }
}
