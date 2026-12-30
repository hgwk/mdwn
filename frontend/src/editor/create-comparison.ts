import { markdown } from "@codemirror/lang-markdown"
import { syntaxHighlighting } from "@codemirror/language"
import { diff, MergeView } from "@codemirror/merge"
import { EditorState } from "@codemirror/state"
import { EditorView, highlightSpecialChars } from "@codemirror/view"

import { koreanLines } from "@/editor/korean-lines"
import { inkHighlightStyle, sourceTheme } from "@/editor/source-theme"
import { markdownSyntax } from "@/editor/markdown-syntax"
import { t } from "@/lib/i18n"

export interface Comparison {
  /** Brings each side to its text as it is now, where the reader is in it. */
  update: (left: string, right: string) => void
  destroy: () => void
}

export interface ComparisonSide {
  label: string
  content: string
  /** The file has gone since; the text is what it last held. */
  gone?: boolean
}

/** A side by the document it is of, for whoever asks what is selected there.
    Another version is one that is neither on disk nor in its tab. */
export interface ComparedSide extends ComparisonSide {
  path: string
  otherVersion?: boolean
}

export interface ComparedPair { left: ComparedSide; right: ComparedSide }

/** How far a change is looked into before it is taken whole: what the view
    itself uses to mark the differences. */
const SCAN_LIMIT = 500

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
  const side = (content: string, other: () => EditorView) => ({
    doc: content,
    extensions: [
      markdown({ extensions: markdownSyntax }),
      syntaxHighlighting(inkHighlightStyle),
      highlightSpecialChars(),
      sourceTheme,
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorView.lineWrapping,
      koreanLines,
      EditorState.tabSize.of(2),
      // One selection in the window, as the reader sees it.
      EditorView.updateListener.of(({ selectionSet, state }) => {
        if (!selectionSet || state.selection.main.empty || other().state.selection.main.empty) return
        other().dispatch({ selection: { anchor: other().state.selection.main.head } })
      }),
    ],
  })

  const view: MergeView = new MergeView({
    parent,
    a: side(left.content, () => view.b),
    b: side(right.content, () => view.a),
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
  scroller?.setAttribute("aria-label", t("Comparison of {left} and {right}", { left: left.label, right: right.label }))

  return {
    update: (leftContent, rightContent) => {
      bringTo(view.a, leftContent)
      bringTo(view.b, rightContent)
    },
    destroy: () => view.destroy(),
  }
}

/** Replaces only what differs, so a selection in the rest stays on its words. */
function bringTo(view: EditorView, content: string) {
  const next = view.state.toText(content)
  if (view.state.doc.eq(next)) return
  view.dispatch({
    changes: diff(view.state.doc.toString(), next.toString(), { scanLimit: SCAN_LIMIT })
      .map(({ fromA, toA, fromB, toB }) => ({ from: fromA, to: toA, insert: next.slice(fromB, toB) })),
  })
}
